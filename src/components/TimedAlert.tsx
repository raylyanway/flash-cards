import Alert, { type AlertProps } from "@mui/material/Alert";
import { useEffect, useRef } from "react";

export const ALERT_DURATION = 5_000;

type TimedAlertProps = Omit<AlertProps, "children" | "onClose"> & {
  message: string;
  onClose: () => void;
  active?: boolean;
};

export function TimedAlert({
  message,
  onClose,
  active = true,
  ...props
}: TimedAlertProps) {
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!active || !message) return;
    const timer = window.setTimeout(() => onCloseRef.current(), ALERT_DURATION);
    return () => window.clearTimeout(timer);
  }, [active, message]);

  return (
    <Alert {...props} onClose={onClose}>
      {message}
    </Alert>
  );
}
