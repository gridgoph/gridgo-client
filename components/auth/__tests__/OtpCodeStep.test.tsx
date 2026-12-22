import { Text } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { OtpCodeStep } from "@/components/auth/OtpCodeStep";

describe("OtpCodeStep", () => {
  it("drops the last code's error once another is typed, and shows the next one", async () => {
    await render(
      <OtpCodeStep heading="Enter the code" body="Sent." code="123456" onChangeCode={() => undefined} onSubmit={() => undefined}
        onResend={() => undefined} busy={false} submitLabel="Verify code" error={<Text>Incorrect code</Text>} />,
    );
    expect(screen.getByText("Incorrect code")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Verification code"), "12345");
    expect(screen.queryByText("Incorrect code")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Verify code" }));
    expect(screen.getByText("Incorrect code")).toBeTruthy();
  });

  it("is a six-digit autofill field, not a recovery-code form", async () => {
    const onChangeCode = jest.fn();
    await render(
      <OtpCodeStep
        heading="Enter the code"
        body="We sent a six-digit code to ana@company.com."
        code=""
        onChangeCode={onChangeCode}
        onSubmit={() => undefined}
        onResend={() => undefined}
        busy={false}
        submitLabel="Verify code"
      />,
    );

    const field = screen.getByLabelText("Verification code");
    expect(field.props.textContentType).toBe("oneTimeCode");
    expect(field.props.autoComplete).toBe("one-time-code");
    expect(field.props.maxLength).toBe(6);
    expect(field.props.keyboardType).toBe("number-pad");
    expect(screen.getByText("Enter the code")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Resend code" })).toBeTruthy();
    expect(screen.queryByText("Recovery code")).toBeNull();
    expect(screen.queryByText("Check your email")).toBeNull();

    await fireEvent.changeText(field, "12-34-56");
    expect(onChangeCode).toHaveBeenCalledWith("123456");
  });

  it("uses the API countdown only when supplied and clears the spoken wait when resending is allowed", async () => {
    jest.useFakeTimers();
    try {
      const onResend = jest.fn();
      await render(
        <OtpCodeStep
          heading="Email verification"
          body="Check your inbox."
          code=""
          onChangeCode={() => undefined}
          onSubmit={() => undefined}
          onResend={onResend}
          resendAfter={new Date(Date.now() + 1_750).toISOString()}
          busy={false}
          submitLabel="Verify email"
        />,
      );
      const resend = () => screen.getByRole("button", { name: /^Resend code/ });
      expect(resend()).toBeDisabled();
      expect(screen.getByText("Resend in 2s")).toBeOnTheScreen();
      await fireEvent.press(resend());
      expect(onResend).not.toHaveBeenCalled();
      await act(() => jest.advanceTimersByTime(1_000));
      expect(resend()).toHaveAccessibleName("Resend code in 1 second");
      await act(() => jest.advanceTimersByTime(1_000));
      expect(resend()).toHaveAccessibleName("Resend code");
      expect(resend()).toBeEnabled();
      await fireEvent.press(resend());
      expect(onResend).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("treats GRIDGO adopt as busy, not only Clerk fetching", async () => {
    await render(
      <OtpCodeStep
        heading="Enter the code"
        body="We sent a six-digit code to ana@company.com."
        code="123456"
        onChangeCode={() => undefined}
        onSubmit={() => undefined}
        busy
        submitLabel="Verify code"
      />,
    );

    expect(screen.getByRole("button", { name: "Checking…" })).toBeTruthy();
    expect(screen.getByLabelText("Verification code").props.editable).toBe(false);
  });
});
