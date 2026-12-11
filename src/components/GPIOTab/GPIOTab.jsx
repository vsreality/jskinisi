// API-v2 actions display controller errors and await command acknowledgements.
import { useCommandAction } from '../../hooks/useCommandAction';
import React, { useState, useContext } from 'react';
import { getBoardProfile, requiresNanoGpioUpdate } from '../../commands/board_profile';
import { ControllerContext } from '../../contexts/ControllerContext';
import './GPIOTab.css';

const GPIOModes = ['INPUT_PULLDOWN', 'INPUT_PULLUP', 'INPUT_NOPULL', 'OUTPUT'];

function GPIOTab() {
    const { controller } = useContext(ControllerContext);
    const profile = getBoardProfile(controller?.boardInfo);
    const needsUpdate = requiresNanoGpioUpdate(controller?.boardInfo);
    const count = needsUpdate ? 0 : profile?.resources.gpio ?? 0;
    return <GPIOControls key={needsUpdate ? 'nano-firmware-update' : profile?.board.revision ?? 'unidentified'} controller={controller}
        count={count} needsUpdate={needsUpdate} />;
}

function GPIOControls({ controller, count, needsUpdate }) {
    const [commandError, runCommand] = useCommandAction();
    const [gpioStates, setGpioStates] = useState(() => Array(count).fill(0));
    const [gpioModes, setGpioModes] = useState(() => Array(count).fill(0));
    const [gpioValues, setGpioValues] = useState(() => Array(count).fill('unknown'));

    const handleModeChange = async (index, mode) => {
        await controller.initialize_gpio_pin(parseInt(index), parseInt(mode));
        setGpioModes(modes => {
            const newModes = [...modes];
            newModes[index] = mode;
            return newModes;
        });
    };

    const handleStateChange = async (index, state) => {
        await controller.set_gpio_pin_state(parseInt(index), parseInt(state));
        setGpioStates(states => {
            const newStates = [...states];
            newStates[index] = state;
            return newStates;
        });
    };

    const toggleStatusLED = async () => {
        await controller.toggle_status_led_state(); // Replace with actual controller method
    };

    const readGPIO = async (index) => {
        // Logic to read GPIO value using controller
        const value = await controller.get_gpio_pin_state(index); // Replace with actual controller method
        setGpioValues(values => {
            const newValues = [...values];
            newValues[index] = value;
            return newValues;
        });
    };

    return (
        <div id="tabGPIO" className="page-layout gpio-page">
            {commandError && <p className="conn-error" role="alert">{commandError}</p>}
            <section className="panel-card gpio-led">
                <div><h2>Status LED</h2><p className="section-help">Toggle the board LED to check its response.</p></div>
                <button className='k-button' onClick={() => runCommand(toggleStatusLED)}>Toggle Status LED</button>
            </section>
            {!count && <p>{needsUpdate
                ? 'Update Nano firmware to protocol 2.27 or newer before using J101 GPIO.'
                : 'GPIO pins are unavailable for this board profile.'}</p>}
            <div className='gpio-container' aria-label="GPIO pins">
            {gpioModes.map((mode, index) => (
                <div key={index} id={`GPIO${index}`} className="gpio-div">
                    <h3>GPIO {index}</h3>
                    <fieldset className="gpio-modes"><legend>Mode</legend>
                    {GPIOModes.map((m, modeIndex) => (
                        <React.Fragment key={modeIndex}>
                            <div>
                                <input
                                    type="radio"
                                    id={`GPIO${index}Mode${m}`} 
                                    name={`GPIO${index}Mode`} 
                                    value={modeIndex} 
                                    checked={mode === modeIndex} 
                                    onChange={() => runCommand(() => handleModeChange(index, modeIndex))}
                                />
                                <label htmlFor={`GPIO${index}Mode${m}`}>{m}</label>
                            </div>
                        </React.Fragment>
                    ))}
                    </fieldset>
                    <div className={`gpioPanel ${mode === 3 ? '' : 'hidden'}`}>
                        <label htmlFor={`GPIO${index}State`}>Output state <output>{gpioStates[index] ? 'High (1)' : 'Low (0)'}</output></label>
                        <input 
                            type="range" 
                            min="0" 
                            max="1" 
                            value={gpioStates[index]}
                            step="1" 
                            id={`GPIO${index}State`} 
                            onChange={(e) => runCommand(() => handleStateChange(index, parseInt(e.target.value)))}
                        /><br/>
                    </div>
                    <div className={`gpioPanel ${mode !== 3 ? '' : 'hidden'}`}>
                        <div><span className="gpio-value-label">Input value</span><output id={`GPIO${index}Value`}>{gpioValues[index]}</output></div>
                        <button className='k-button' id={`buttonGPIO${index}Read`} onClick={() => runCommand(() => readGPIO(index))}>Read</button>
                    </div>
                </div>
            ))}
            </div>
        </div>
    );
}

export default GPIOTab;
