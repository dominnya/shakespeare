/**
 * Asks before the tab closes or reloads while uploads run, as that would
 * cut them off. Moving around the app doesn't: the queue keeps going.
 */
export default defineNuxtPlugin(() => {
  const { active } = useUploadQueue();

  const warn = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    // Older browsers only ask when returnValue is set
    event.returnValue = "";
  };

  watch(active, uploading => {
    if (uploading) window.addEventListener("beforeunload", warn);
    else window.removeEventListener("beforeunload", warn);
  });
});
