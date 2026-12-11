// File: GPIOTab.test.jsx
// Controller ERROR replies must be visible rather than becoming unhandled promises.
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import GPIOTab from './GPIOTab';
import { ControllerContext } from '../../contexts/ControllerContext';

describe('GPIO command errors', () => {
  it('shows a rejected LED command', async () => {
    const controller = { toggle_status_led_state: vi.fn().mockRejectedValue(new Error('Controller unavailable')) };
    render(<ControllerContext.Provider value={{ controller }}><GPIOTab /></ControllerContext.Provider>);
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Status LED' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Controller unavailable');
  });
});

it('uses the exact GPIO count and sends the Nano connector channel without pin remapping', async () => {
  const controller = {boardInfo:{board_model:1,board_major:0,board_minor:3,board_patch:1,protocol_major:2,protocol_minor:27},
    get_gpio_pin_state:vi.fn(async()=>1), initialize_gpio_pin:vi.fn()};
  const tab = board => <ControllerContext.Provider value={{controller:board}}><GPIOTab /></ControllerContext.Provider>;
  const {rerender} = render(tab(controller));
  expect(screen.getAllByRole('heading',{name:/^GPIO /})).toHaveLength(10);
  const pin = within(screen.getByRole('heading',{name:'GPIO 9'}).parentElement);
  fireEvent.click(pin.getByRole('button',{name:'Read'}));
  expect(await pin.findByText('1')).toBeVisible();
  expect(controller.get_gpio_pin_state).toHaveBeenCalledExactlyOnceWith(9);
  rerender(tab({...controller,boardInfo:{...controller.boardInfo,board_minor:4,board_patch:0}}));
  expect(screen.getAllByRole('heading',{name:/^GPIO /})).toHaveLength(8);
  expect(screen.queryByRole('heading',{name:'GPIO 9'})).not.toBeInTheDocument();
});

it('keeps the LED but hides the final Nano GPIO controls on older firmware', () => {
  const controller = {boardInfo:{board_model:1,board_major:0,board_minor:3,board_patch:1,protocol_major:2,protocol_minor:26}};
  const tab = board => <ControllerContext.Provider value={{controller:board}}><GPIOTab /></ControllerContext.Provider>;
  const {rerender} = render(tab(controller));
  expect(screen.queryByRole('heading',{name:/^GPIO /})).not.toBeInTheDocument();
  expect(screen.getByText(/Update Nano firmware.*J101 GPIO/)).toBeVisible();
  expect(screen.getByRole('button',{name:'Toggle Status LED'})).toBeEnabled();
  rerender(tab({...controller,boardInfo:{...controller.boardInfo,protocol_minor:27}}));
  expect(screen.getAllByRole('heading',{name:/^GPIO /})).toHaveLength(10);
  rerender(tab(controller));
  expect(screen.queryByRole('heading',{name:/^GPIO /})).not.toBeInTheDocument();
});
