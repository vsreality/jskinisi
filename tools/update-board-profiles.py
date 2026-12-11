"""Bundle public firmware board profiles for the JavaScript SDK."""
import argparse
import json
from pathlib import Path
import re
from urllib.parse import quote
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fields(value, names, at):
    require(isinstance(value, dict) and set(value) == set(names), at + ': invalid fields')


def integer(value, low, high):
    return type(value) is int and low <= value <= high


def validate(bundle):
    """Reject unsupported formats or private hardware fields before replacing output."""
    fields(bundle, ('schema_version', 'boards'), 'profiles')
    require(type(bundle['schema_version']) is int and bundle['schema_version'] == 1, 'Unsupported profile schema')
    require(isinstance(bundle['boards'], list) and bool(bundle['boards']), 'Expected board profiles')
    identities = set()
    for profile in bundle['boards']:
        fields(profile, ('board', 'resources', 'motor_features', 'sensors') +
               tuple(key for key in ('pwm_frequency', 'power', 'capabilities', 'imu_geometry') if key in profile), 'board profile')
        if 'imu_geometry' in profile:
            geometry = profile['imu_geometry']
            fields(geometry, ('underside_center_to_imu_um',), 'imu_geometry')
            vector = geometry['underside_center_to_imu_um']
            require(isinstance(vector, list) and len(vector) == 3 and
                    all(integer(v, -(2**31), 2**31 - 1) for v in vector), 'Invalid intrinsic IMU vector')
        if 'capabilities' in profile:
            fields(profile['capabilities'], ('fusion_experiment',) + tuple(key for key in ('configuration_persistence', 'imu_tracking', 'feedback_source_selector', 'feedback_source_health', 'imu_mounting') if key in profile['capabilities']), 'capabilities')
            if 'configuration_persistence' in profile['capabilities']:
                require(type(profile['capabilities']['configuration_persistence']) is bool, 'Invalid configuration persistence capability')
            if 'imu_mounting' in profile['capabilities']:
                require(type(profile['capabilities']['imu_mounting']) is bool, 'Invalid IMU mounting capability')
            require(type(profile['capabilities']['fusion_experiment']) is bool, 'Invalid fusion capability')
            if 'feedback_source_selector' in profile['capabilities']:
                require(type(profile['capabilities']['feedback_source_selector']) is bool, 'Invalid feedback source selector capability')
            if 'feedback_source_health' in profile['capabilities']:
                require(type(profile['capabilities']['feedback_source_health']) is bool, 'Invalid feedback source health capability')
            if 'imu_tracking' in profile['capabilities']:
                require(type(profile['capabilities']['imu_tracking']) is bool, 'Invalid IMU tracking capability')
        if 'power' in profile:
            fields(profile['power'], ('driver_sleep',) + (('board_idle',) if 'board_idle' in profile['power'] else ()), 'power')
            require(type(profile['power']['driver_sleep']) is bool, 'Invalid driver sleep capability')
            if 'board_idle' in profile['power']:
                require(type(profile['power']['board_idle']) is bool, 'Invalid board idle capability')
        if 'pwm_frequency' in profile:
            pwm = profile['pwm_frequency']
            fields(pwm, ('default_hz', 'supported_hz'), 'PWM frequency')
            values = pwm['supported_hz']
            require(isinstance(values, list) and 1 <= len(values) <= 255 and
                    all(integer(v, 1, 0xffffffff) for v in values) and values == sorted(set(values)) and
                    integer(pwm['default_hz'], 1, 0xffffffff) and pwm['default_hz'] in values, 'Invalid PWM frequencies')
        board = profile['board']
        fields(board, ('model', 'revision'), 'board identity')
        require(integer(board['model'], 1, 255), 'Invalid board model')
        revision = board['revision']
        require(isinstance(revision, str) and re.fullmatch(r'(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)', revision), 'Invalid board revision')
        require(all(int(v) <= 255 for v in revision.split('.')), 'Invalid board revision')
        identity = (board['model'], revision)
        require(identity not in identities, 'Duplicate board identity')
        identities.add(identity)
        resources = profile['resources']
        fields(resources, ('motors', 'encoders', 'gpio', 'status_leds'), 'resources')
        require(all(integer(v, 0, 255) for v in resources.values()), 'Invalid resource count')
        features = profile['motor_features']
        require(isinstance(features, list) and len(features) == resources['motors'], 'Motor feature count mismatch')
        for index, feature in enumerate(features):
            keys = ('id', 'current_sense', 'current_limit', 'fault_reporting')
            fields(feature, keys + (('current_limit_options',) if 'current_limit_options' in feature else ()), 'motor features')
            if 'current_limit_options' in feature:
                require(feature['current_limit'] is True, 'Options require current-limit hardware')
                options = feature['current_limit_options']
                fields(options, ('type', 'supported_thresholds_ma', 'can_disable'), 'current-limit options')
                require(options['type'] == 'discrete', 'Unsupported current-limit option type')
                require(type(options['can_disable']) is bool, 'Invalid can_disable flag')
                values = options['supported_thresholds_ma']
                require(isinstance(values, list) and 1 <= len(values) <= 255 and
                        all(integer(v, 1, 65535) for v in values) and values == sorted(set(values)),
                        'Invalid supported current-limit thresholds')
            require(type(feature['id']) is int and feature['id'] == index, 'Invalid motor ID')
            require(type(feature['current_sense']) is bool and type(feature['current_limit']) is bool and type(feature['fault_reporting']) is bool, 'Invalid motor features')
        fields(profile['sensors'], ('temperature', 'imu'), 'sensors')
        for kind, sensors in profile['sensors'].items():
            require(isinstance(sensors, list) and len(sensors) <= 255, 'Invalid sensor list')
            for index, sensor in enumerate(sensors):
                fields(sensor, ('id',) if kind == 'temperature' else ('id', 'accelerometer', 'gyroscope'), 'sensor')
                require(type(sensor['id']) is int and sensor['id'] == index, 'Invalid sensor ID')
                if kind == 'imu':
                    require(type(sensor['accelerometer']) is bool and type(sensor['gyroscope']) is bool, 'Invalid IMU features')
    return bundle


def generate(bundle):
    validate(bundle)
    return ('// Generated by tools/update-board-profiles.py. DO NOT EDIT.\n'
            f'export const BOARD_PROFILE_SCHEMA_VERSION = {bundle["schema_version"]};\n'
            'export const BOARD_PROFILES = ' + json.dumps(bundle['boards'], indent=2) + ';\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--profiles', type=Path, help='Generated firmware include/board_profiles.json')
    source.add_argument('--branch', help='Firmware repository branch to import')
    parser.add_argument('--check', action='store_true', help='Check bundled output without writing')
    args = parser.parse_args()
    if args.profiles:
        raw = args.profiles.read_text(encoding='utf-8')
    else:
        url = ('https://raw.githubusercontent.com/szolotykh/kinisi-motor-controller-firmware/' +
               quote(args.branch, safe='') + '/include/board_profiles.json')
        with urlopen(url, timeout=30) as response:
            raw = response.read().decode('utf-8')
    bundle = json.loads(raw)
    generated = generate(bundle)  # Validate all profiles before touching either output.
    outputs = {ROOT / 'src/commands/board_profiles.js': generated,
               ROOT / 'tools/board_profiles.json': json.dumps(bundle, indent=2) + '\n'}
    for path, content in outputs.items():
        if args.check:
            require(path.exists() and path.read_text(encoding='utf-8') == content,
                    'Bundled board profiles are stale; run tools/update-board-profiles.py')
        else:
            path.write_text(content, encoding='utf-8', newline='\n')


if __name__ == '__main__':
    main()
