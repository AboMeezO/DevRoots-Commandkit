import type { EventHandlerOptions, EventHandlerData } from "./typings";
import type { CommandHandler } from "../command-handler/CommandHandler";
import { getFilePaths, getFolderPaths } from "../../utils/get-paths";
import { toFileURL } from "../../utils/resolve-file-url";
import { clone } from "../../utils/clone";
import colors from "../../utils/colors";

/**
 * A handler for client events.
 */
export class EventHandler {
  #data: EventHandlerData;
  #registeredListeners: { name: string; listener: (...args: any[]) => void }[] =
    [];

  constructor({ ...options }: EventHandlerOptions) {
    this.#data = {
      ...options,
      events: [],
    };
  }

  async init() {
    await this.#buildEvents();
    this.#registerEvents();
  }

  async #buildEvents() {
    const eventFolderPaths = await getFolderPaths(this.#data.eventsPath);

    for (const eventFolderPath of eventFolderPaths) {
      const eventName = eventFolderPath
        .replace(/\\\\|\\/g, "/")
        .split("/")
        .pop() as string;

      const allowedExtensions = /\.(js|mjs|cjs|ts)$/i;
      const eventPaths = await getFilePaths(eventFolderPath, true);

      const eventFilePaths = eventPaths.filter((path) =>
        allowedExtensions.test(path),
      );

      const eventObj = {
        name: eventName,
        functions: [] as Function[],
      };

      this.#data.events.push(eventObj);

      for (const eventFilePath of eventFilePaths) {
        const modulePath = toFileURL(eventFilePath);

        let importedFunction = (await import(`${modulePath}?t=${Date.now()}`))
          .default;
        let eventFunction = clone(importedFunction);

        // If it's CommonJS, invalidate the import cache
        if (typeof module !== "undefined" && typeof require !== "undefined") {
          delete require.cache[require.resolve(eventFilePath)];
        }

        if (eventFunction?.default) {
          eventFunction = eventFunction.default;
        }

        const compactFilePath =
          eventFilePath.split(process.cwd())[1] || eventFilePath;

        if (typeof eventFunction !== "function") {
          console.log(
            colors.yellow(
              `⏩ Ignoring: Event ${compactFilePath} does not export a function.`,
            ),
          );
          continue;
        }

        eventObj.functions.push(eventFunction);
      }
    }
  }

  #registerEvents() {
    const client = this.#data.client;
    const handler = this.#data.commandKitInstance;

    for (const eventObj of this.#data.events) {
      const listenerWrapper = async (...params: any[]) => {
        for (const eventFunction of eventObj.functions) {
          const stopEventLoop = await eventFunction(
            ...params,
            client,
            handler,
            this.#data.context,
          );

          if (stopEventLoop) {
            break;
          }
        }
      };

      this.#registeredListeners.push({
        name: eventObj.name,
        listener: listenerWrapper,
      });

      client.on(eventObj.name, listenerWrapper);
    }
  }

  get events() {
    return this.#data.events;
  }

  async reloadEvents(commandHandler?: CommandHandler) {
    if (!this.#data.eventsPath) {
      throw new Error(
        'Cannot reload events as "eventsPath" was not provided when instantiating CommandKit.',
      );
    }

    this.#data.events = [];

    await this.#buildEvents();

    this.destroy();

    this.#registerEvents();

    // Re-register "interactionCreate" event for application commands.
    commandHandler?.handleCommands();
  }

  /**
   * Cleanly destroys the event handler by removing all registered listeners.
   */
  destroy() {
    for (const { name, listener } of this.#registeredListeners) {
      this.#data.client.off(name, listener);
    }
    this.#registeredListeners = [];
  }
}
