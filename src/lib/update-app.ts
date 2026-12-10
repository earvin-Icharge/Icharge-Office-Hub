/** Load the newest Office Hub: refresh the offline helper (service worker), then reload. What's new shows after only when the version number is new. */
export async function updateApp() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update();
    reg?.waiting?.postMessage("SKIP_WAITING");
  } catch {
    /* no service worker */
  }
  window.location.reload();
}
