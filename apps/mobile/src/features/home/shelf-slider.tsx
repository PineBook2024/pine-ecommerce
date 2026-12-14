import { useCallback, useRef, useState, type ReactNode } from "react";
import { ScrollView, type StyleProp, type ViewStyle } from "react-native";
import { useFocusEffect } from "expo-router";
import { useReducedMotion } from "react-native-reanimated";

export function ShelfSlider({
  label,
  step,
  children,
  contentContainerStyle,
}: {
  label: string;
  step: number;
  children: ReactNode;
  contentContainerStyle: StyleProp<ViewStyle>;
}) {
  const ref = useRef<ScrollView>(null);
  const reduced = useReducedMotion();
  const [offset, setOffset] = useState(0);
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  const [touching, setTouching] = useState(false);
  const end = Math.max(0, content - viewport);
  useFocusEffect(
    useCallback(() => {
      if (end <= 1 || touching) return;
      const timer = setTimeout(() => {
        ref.current?.scrollTo({
          x: offset >= end - 1 ? 0 : Math.min(end, offset + step),
          animated: !reduced,
        });
      }, 4000);
      return () => clearTimeout(timer);
    }, [end, offset, step, reduced, touching]),
  );
  return (
    <ScrollView
      ref={ref}
      horizontal
      accessibilityLabel={label + " slider"}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={contentContainerStyle}
      snapToInterval={step}
      decelerationRate="fast"
      disableIntervalMomentum
      scrollEventThrottle={16}
      onTouchStart={() => setTouching(true)}
      onTouchEnd={() => setTouching(false)}
      onTouchCancel={() => setTouching(false)}
      onLayout={(event) => setViewport(event.nativeEvent.layout.width)}
      onContentSizeChange={(width) => setContent(width)}
      onScroll={(event) => setOffset(event.nativeEvent.contentOffset.x)}
    >
      {children}
    </ScrollView>
  );
}
