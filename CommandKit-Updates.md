# CommandKit Update Proposal: Hot-Reload & Cleanup Support

## Objective

To fully support the new **Hot-Reloading Plugin System**, CommandKit needs the ability to cleanly "unload" or "destroy" an instance. Currently, when a plugin reloads, CommandKit remains active in the background, leading to:

1. **Duplicate Event Listeners**: Multiple instances responding to the same event.
2. **Memory Leaks**: Event listeners holding onto old client/plugin contexts.
3. **Execution Errors**: Old code trying to interact with reloaded databases or systems.

---

## 1. Main `CommandKit` Class Changes

The main class should act as the orchestrator for the cleanup.

### Add a `destroy()` Method

Add a methods to `src/CommandKit.ts` (or the main entry point):

```typescript
// In CommandKit class
public destroy() {
    this.#commandHandler?.destroy();
    this.#eventHandler?.destroy();
    this.#validationHandler?.destroy();
}
```

---

## 2. `CommandHandler` Updates

The Command Handler creates a global `interactionCreate` listener. We need to track this specific function to remove it later.

### Changes in `src/handlers/command-handler/CommandHandler.ts`

**1. Add a private property to store the listener:**

```typescript
#interactionListener: ((interaction: Interaction) => void) | null = null;
```

**2. Modify `handleCommands()` to store the reference:**

```typescript
handleCommands() {
    this.#interactionListener = async (interaction) => {
        // ... existing logic ...
    };

    this.#data.client.on("interactionCreate", this.#interactionListener);
}
```

**3. Implement `destroy()`:**

```typescript
destroy() {
    if (this.#interactionListener) {
        this.#data.client.off("interactionCreate", this.#interactionListener);
        this.#interactionListener = null;
    }
}
```

---

## 3. `EventHandler` Updates

The Event Handler is the most critical as it can register dozens of listeners. We must keep track of every listener attached to the client.

### Changes in `src/handlers/event-handler/EventHandler.ts`

**1. Add a property to track registered listeners:**

```typescript
// Array of objects containing the event name and the wrapper function
#registeredListeners: { name: string, listener: (...args: any[]) => void }[] = [];
```

**2. Refactor `#registerEvents()` to use the tracker:**

```typescript
#registerEvents() {
    const client = this.#data.client;

    for (const eventObj of this.#data.events) {
        // Define the wrapper function
        const listenerWrapper = async (...params: any[]) => {
            for (const eventFunction of eventObj.functions) {
                const stopEventLoop = await eventFunction(...params, client, this.#data.commandKitInstance, this.#data.context);
                if (stopEventLoop) break;
            }
        };

        // Store the reference
        this.#registeredListeners.push({ name: eventObj.name, listener: listenerWrapper });

        // Register it
        client.on(eventObj.name, listenerWrapper);
    }
}
```

**3. Implement `destroy()`:**

```typescript
destroy() {
    const client = this.#data.client;
    for (const { name, listener } of this.#registeredListeners) {
        client.off(name, listener);
    }
    this.#registeredListeners = [];
}
```

---

## 4. `ValidationHandler` Updates

If the Validation Handler caches modules or sets up any persistent state, it should also have a `destroy()` method, even if it's currently empty, to maintain the interface.

---

## 5. Summary of Necessary Library Methods

The following methods from the `discord.js` Client MUST be used for cleanup:

- `client.off(eventName, listener)`: Removes a specific listener.
- `client.removeListener(eventName, listener)`: (Alias for `.off()`).

## 6. Target Usage in Main Bot

Once these updates are made to CommandKit, the plugin usage will look like this:

```javascript
// Inside a Plugin class
async onDisable() {
    if (this.handler) {
        this.handler.destroy(); // Cleanly removes all commands and events from this plugin
        console.log("CommandKit instance destroyed for plugin reload.");
    }
}
```
