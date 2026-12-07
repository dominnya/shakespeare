interface Toast {
  id: number;
  message: string;
  tone: "default" | "error";
}

let nextId = 0;

/** Short-lived notifications rendered by `<UiToaster>`. */
export function useToast() {
  const toasts = useState<Toast[]>("toasts", () => []);

  function show(message: string, tone: Toast["tone"] = "default") {
    const id = nextId++;
    toasts.value.push({ id, message, tone });
    setTimeout(() => {
      toasts.value = toasts.value.filter(toast => toast.id !== id);
    }, 2400);
  }

  return { toasts, show };
}
