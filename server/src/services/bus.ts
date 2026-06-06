import EventEmitter from 'events';
import { TVState } from '../types/index';

declare interface TelemetryBusClass {
  emit(event: 'tv:update',    state: TVState): boolean;
  emit(event: 'tv:offline',   payload: { id: string }): boolean;
  emit(event: 'stream:error', payload: { reason: string }): boolean;
  on(event: 'tv:update',    listener: (state: TVState) => void): this;
  on(event: 'tv:offline',   listener: (payload: { id: string }) => void): this;
  on(event: 'stream:error', listener: (payload: { reason: string }) => void): this;
}

class TelemetryBusClass extends EventEmitter {}

export const telemetryBus = new TelemetryBusClass();
