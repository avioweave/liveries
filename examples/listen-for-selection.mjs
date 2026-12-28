// Listen for the gallery's "Send to hangar" choice (docs/FORMAT.md, "Selection message").
// Works in any page on the same origin as the gallery; use it to repaint your model when the user picks a design.
export function listenForLiveries (onChoice, { Channel = globalThis.BroadcastChannel, storage = globalThis.localStorage } = {}) {
  // A choice made before this page opened:
  const last = storage?.getItem('avioweave.livery.selection')
  if (last) onChoice(JSON.parse(last))
  // Choices made while this page is open:
  const channel = new Channel('avioweave-livery')
  channel.onmessage = event => onChoice(event.data)
  return () => channel.close()
}
