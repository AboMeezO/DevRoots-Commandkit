import type { Client } from 'discord.js';
import type { CommandKit } from '../../CommandKit';

/**
 * Event handler options.
 */
export interface EventHandlerOptions {
    client: Client;
    eventsPath: string;
    commandKitInstance: CommandKit;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    context?: Record<string, any>;
}

/**
 * Private event handler data.
 */
export interface EventHandlerData extends EventHandlerOptions {
    events: { name: string; functions: Function[] }[];
}
