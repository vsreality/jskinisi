import { BOARD_PROFILES, BOARD_PROFILE_SCHEMA_VERSION } from './board_profiles.js';
import { supportsTemperatureRead } from './temperature.js';
import { supportsImuRead } from './imu.js';

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

if (BOARD_PROFILE_SCHEMA_VERSION !== 1) throw new Error('Unsupported bundled board profile schema');
const profiles = new Map(BOARD_PROFILES.map(profile =>
  [`${profile.board.model}:${profile.board.revision}`, freeze(profile)]));

/** Select a bundled profile by the exact hardware identity returned in INIT. */
export function getBoardProfile(info) {
  if (!info || !['board_model', 'board_major', 'board_minor', 'board_patch']
    .every(field => Number.isInteger(info[field]) && info[field] >= 0 && info[field] <= 255)) return null;
  return profiles.get(`${info.board_model}:${info.board_major}.${info.board_minor}.${info.board_patch}`) ?? null;
}

/** Physical presence only; firmware may not implement commands for this sensor. */
export function hasBoardSensor(info, kind, index = 0) {
  if (!Number.isInteger(index) || index < 0 || index > 255) return false;
  const profile = getBoardProfile(info);
  return Object.hasOwn(profile?.sensors ?? {}, kind) && profile.sensors[kind].some(sensor => sensor.id === index);
}

/** A usable feature needs both known hardware and compatible firmware commands. */
export function supportsBoardSensor(info, kind, index = 0) {
  const protocolSupported = kind === 'temperature' ? supportsTemperatureRead(info)
    : kind === 'imu' ? supportsImuRead(info) : false;
  return protocolSupported && hasBoardSensor(info, kind, index);
}

/** Current sensing is indexed by motor, independently of motor initialization. */
export function supportsMotorCurrent(info, index = 0) {
  return info?.protocol_major === 2 && info.protocol_minor >= 7 && Number.isInteger(index) &&
    (getBoardProfile(info)?.motor_features.some(motor => motor.id === index && motor.current_sense) ?? false);
}

/** Fault reporting is available independently of motor initialization. */
export function supportsMotorFaults(info, index = 0) {
  return info?.protocol_major === 2 && info.protocol_minor >= 8 && Number.isInteger(index) &&
    (getBoardProfile(info)?.motor_features.some(motor => motor.id === index && motor.fault_reporting) ?? false);
}

/** Hardware options, even when connected firmware predates the command; null if unknown/absent. */
export function getMotorCurrentLimitOptions(info, index = 0) {
  if (!Number.isInteger(index) || index < 0) return null;
  return getBoardProfile(info)?.motor_features.find(m => m.id === index)?.current_limit_options ?? null;
}

export function supportsMotorCurrentLimit(info, index = 0) {
  return info?.protocol_major === 2 && info.protocol_minor >= 11 && getMotorCurrentLimitOptions(info, index) !== null;
}

export function getPwmFrequencyOptions(info) { return getBoardProfile(info)?.pwm_frequency ?? null; }
export function supportsPwmFrequency(info) {
  return info?.protocol_major === 2 && info.protocol_minor >= 13 && getPwmFrequencyOptions(info) !== null;
}

/** The exact profile advertises storage; Nano 1.0 first shipped it in protocol 2.27. */
export function supportsConfigurationPersistence(info) {
  const profile = getBoardProfile(info);
  if (profile?.capabilities?.configuration_persistence !== true || profile.board.model !== 1) return false;
  const minimum = { '0.3.1': 27, '0.4.0': 14 }[profile.board.revision];
  return minimum !== undefined && info.protocol_major === 2 && Number.isInteger(info.protocol_minor) &&
    info.protocol_minor >= minimum && info.protocol_minor <= 255;
}

export function requiresNanoGpioUpdate(info) {
  const board = getBoardProfile(info)?.board;
  return board?.model === 1 && board.revision === '0.3.1' &&
    (info.protocol_major !== 2 || !Number.isInteger(info.protocol_minor) || info.protocol_minor < 27);
}

/** The inhibit has different hardware behavior on the exact supported boards. */
export function getDriverSleepKind(info) {
  const profile = getBoardProfile(info);
  if (profile?.power?.driver_sleep !== true || profile.board.model !== 1) return null;
  if (['0.3.0', '0.3.1'].includes(profile.board.revision)) return 'input_low';
  if (profile.board.revision === '0.4.0') return 'sleep_pin';
  return null;
}

/** The same commands became available on DRV8870 boards in protocol 2.17. */
export function supportsDriverSleep(info) {
  const kind = getDriverSleepKind(info);
  return kind !== null && info?.protocol_major === 2 && Number.isInteger(info.protocol_minor) &&
    info.protocol_minor >= (kind === 'input_low' ? 17 : 15) && info.protocol_minor <= 255;
}

export function supportsBoardIdle(info) {
  const profile = getBoardProfile(info);
  const minimum = profile?.board.model === 1
    ? { '0.3.0': 18, '0.3.1': 18, '0.4.0': 16 }[profile.board.revision] : undefined;
  return minimum !== undefined && info?.protocol_major === 2 && Number.isInteger(info.protocol_minor) &&
    info.protocol_minor >= minimum && info.protocol_minor <= 255 && profile.power?.board_idle === true;
}

/** Narrow volatile experiment; legacy encoder control remains the default. */
export function supportsFusionExperiment(info) {
  const profile = getBoardProfile(info);
  return profile?.board.model === 1 && profile.board.revision === '0.4.0' &&
    profile.capabilities?.fusion_experiment === true && info?.protocol_major === 2 &&
    Number.isInteger(info.protocol_minor) && info.protocol_minor >= 19 && info.protocol_minor <= 255;
}

export function supportsFeedbackSourceSelector(info) {
  const profile = getBoardProfile(info);
  return profile?.board.model === 1 && profile.board.revision === '0.4.0' &&
    profile.capabilities?.feedback_source_selector === true && info.protocol_major === 2 &&
    Number.isInteger(info.protocol_minor) && info.protocol_minor >= 21 && info.protocol_minor <= 255;
}

export function supportsFeedbackSourceHealth(info) {
  return supportsFeedbackSourceSelector(info) && info.protocol_minor >= 22 &&
    getBoardProfile(info).capabilities.feedback_source_health === true;
}

export function supportsImuTracking(info) {
  const profile = getBoardProfile(info);
  return profile?.board.model === 1 && profile.board.revision === '0.4.0' &&
    profile.capabilities?.imu_tracking === true && info?.protocol_major === 2 &&
    Number.isInteger(info.protocol_minor) && info.protocol_minor >= 20 && info.protocol_minor <= 255;
}

export function supportsImuMounting(info) {
  const profile = getBoardProfile(info);
  return profile?.board.model === 1 && profile.board.revision === '0.4.0' &&
    profile.capabilities?.imu_mounting === true && info.protocol_major === 2 &&
    Number.isInteger(info.protocol_minor) && info.protocol_minor >= 23 && info.protocol_minor <= 255;
}

/** The board-center mount contract begins in protocol 2.24. */
export function supportsBoardMounting(info) {
  return supportsImuMounting(info) && info.protocol_minor >= 24;
}

export function supportsOmniOrientation(info) {
  return info?.protocol_major === 2 && Number.isInteger(info.protocol_minor) &&
    info.protocol_minor >= 26 && info.protocol_minor <= 255;
}

/** Protocol-wide oriented initializer and running roller-arrangement readback. */
export function supportsMecanumOrientation(info) {
  return info?.protocol_major === 2 && Number.isInteger(info.protocol_minor) &&
    info.protocol_minor >= 25 && info.protocol_minor <= 255;
}
