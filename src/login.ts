import { showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { connectPresenter } from "./api";

export default async function login() {
  const toast = await showToast(Toast.Style.Animated, "Connecting to Inalia…");
  try {
    await connectPresenter();
    toast.style = Toast.Style.Success;
    toast.title = "Signed in to Inalia";
    toast.message = "Run Search Talks to get started.";
  } catch (error) {
    await toast.hide();
    await showFailureToast(error, { title: "Could not log in to Inalia" });
  }
}
