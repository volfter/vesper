import { BlurTargetView } from 'expo-blur';
import {
  createContext,
  useContext,
  useRef,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react';
import type { View } from 'react-native';

type GlassTargetRef = RefObject<ComponentRef<typeof View> | null>;

const GlassTargetContext = createContext<GlassTargetRef | null>(null);

/**
 * One blur target for the whole screen. Android needs it for `BlurView` to
 * pick up what is painted underneath; iOS ignores it.
 */
export function GlassTargetProvider({ children }: { children: ReactNode }) {
  const ref = useRef<ComponentRef<typeof View> | null>(null);

  return (
    <GlassTargetContext.Provider value={ref}>
      <BlurTargetView ref={ref} style={{ flex: 1 }}>
        {children}
      </BlurTargetView>
    </GlassTargetContext.Provider>
  );
}

export function useGlassTarget(): GlassTargetRef | null {
  return useContext(GlassTargetContext);
}
