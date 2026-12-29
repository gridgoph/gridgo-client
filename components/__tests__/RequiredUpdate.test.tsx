import { fireEvent, screen } from "@testing-library/react-native";
import { Linking } from "react-native";
import { RequiredUpdate } from "@/components/RequiredUpdate";
import { me } from "@/lib/api";
import { useDesignPreview } from "@/store/designPreview";
import { renderScreen } from "@/test/renderScreen";

jest.mock("@/lib/buildDistribution", () => ({ appInstallChannel: () => "play" }));
jest.mock("@/lib/api", () => ({ me: jest.fn() }));

it("has no skip, targets this install and stays blocked after an offline check", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
  jest.mocked(me).mockRejectedValueOnce(new Error("offline"));
  useDesignPreview.setState({ owner: "tester", required: 90 });
  await renderScreen(<RequiredUpdate minimum={90} />);
  expect(screen.queryByText("Later")).toBeNull();
  await fireEvent.press(screen.getByText("Update now"));
  expect(open).toHaveBeenCalledWith("market://details?id=ph.gridgo.client");
  await fireEvent.press(screen.getByText("Check again"));
  expect(await screen.findByText(/Couldn’t check for updates/)).toBeTruthy();
  expect(useDesignPreview.getState().required).toBe(90);
  open.mockRestore();
});
