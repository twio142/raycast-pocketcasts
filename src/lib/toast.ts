import { openExtensionPreferences, showToast, Toast } from "@raycast/api";
import { AuthError } from "../api/client";

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Failure toast; credential problems get an "Open Preferences" action. */
export async function showErrorToast(error: unknown, title = "Something went wrong"): Promise<void> {
  if (error instanceof AuthError) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Pocket Casts login failed",
      message: error.message,
      primaryAction: { title: "Open Preferences", onAction: () => openExtensionPreferences() },
    });
    return;
  }
  await showToast({ style: Toast.Style.Failure, title, message: errorMessage(error) });
}

/** Animated toast while `task` runs, then Success with `success(result)` or Failure with the error. */
export async function withToast<T>(
  progress: string,
  success: string | ((result: T) => string),
  task: () => Promise<T>,
): Promise<T | undefined> {
  const toast = await showToast({ style: Toast.Style.Animated, title: progress });
  try {
    const result = await task();
    toast.style = Toast.Style.Success;
    toast.title = typeof success === "function" ? success(result) : success;
    return result;
  } catch (error) {
    await toast.hide();
    await showErrorToast(error, `Failed: ${progress.replace(/…$/, "")}`);
    return undefined;
  }
}
