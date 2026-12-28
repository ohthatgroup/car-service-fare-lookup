import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount } from "../account";
import { changeDevice, fetchDevices, removeDevice, turnAlertsOn, type Device, type DeviceChange } from "./alerts";

/** The devices the driver's alerts go to, and what can be done with each. A change shows at once and goes back if it isn't saved. */
export function useDevices(enabled: boolean) {
  const account = useAccount();
  const queryClient = useQueryClient();
  const userId = account.status === "signedIn" ? account.userId : null;
  const key = ["devices", userId] as const;
  const query = useQuery({ queryKey: key, queryFn: fetchDevices, enabled: enabled && !!userId });
  const show = (update: (devices: Device[]) => Device[]) => queryClient.setQueryData<Device[]>(key, devices => (devices ? update(devices) : devices));
  // Done once the list is read again, so a switch never flips back in between.
  const after = <T,>(work: Promise<T>) => work.finally(() => queryClient.invalidateQueries({ queryKey: key }));
  return {
    devices: query.data,
    failed: query.isError && !query.data,
    change: async (device: Device, change: DeviceChange) => {
      await queryClient.cancelQueries({ queryKey: key });
      show(devices => devices.map(item => (item.endpoint === device.endpoint ? { ...item, ...change } : item)));
      return after(changeDevice(device.endpoint, change));
    },
    /** Turns alerts on for the device in hand; call it from the tap, since iOS asks for permission then. */
    turnOn: (kept: Device | undefined) => after(turnAlertsOn(!!kept)),
    remove: (device: Device) => after(removeDevice(device)),
  };
}
