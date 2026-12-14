import { useMediaQuery } from '@mantine/hooks';

/** True when a container takes its phone form: width at most 768 px, or a coarse pointer with height at most 500 px. */
export function useIsPhoneContainer(): boolean {
  return (
    useMediaQuery(
      '(max-width: 768px), (pointer: coarse) and (max-height: 500px)',
      false,
    ) ?? false
  );
}
