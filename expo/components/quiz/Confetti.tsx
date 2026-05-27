import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, View } from "react-native";

const CONFETTI_COLORS: string[] = ["#FFD700", "#FF6B6B", "#4ECDC4", "#45B7D1", "#96CEB4", "#FFEAA7", "#DDA0DD", "#98D8C8"];

type ConfettiStyles = {
  confettiContainer: object;
  confettiPiece: object;
};

type ConfettiPieceProps = {
  delay: number;
  color: string;
  startX: number;
  styles: ConfettiStyles;
};

function ConfettiPiece({ delay, color, startX, styles }: ConfettiPieceProps) {
  const translateY = useRef(new Animated.Value(-50)).current;
  const translateX = useRef(new Animated.Value(startX)).current;
  const rotate = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const animation = Animated.parallel([
      Animated.timing(translateY, {
        toValue: 600,
        duration: 2500,
        delay,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: startX + (Math.random() - 0.5) * 100,
        duration: 2500,
        delay,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      }),
      Animated.timing(rotate, {
        toValue: Math.random() * 10,
        duration: 2500,
        delay,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 2500,
        delay,
        useNativeDriver: true,
      }),
    ]);
    animation.start();
  }, [delay, opacity, rotate, startX, translateX, translateY]);

  return (
    <Animated.View
      style={[
        styles.confettiPiece,
        {
          backgroundColor: color,
          transform: [
            { translateY },
            { translateX },
            { rotate: rotate.interpolate({ inputRange: [0, 10], outputRange: ["0deg", "360deg"] }) },
          ],
          opacity,
        },
      ]}
    />
  );
}

/** Celebration animation used when a quiz session is completed. */
export function Confetti({ styles }: { styles: ConfettiStyles }) {
  const pieces = useMemo(() => {
    return Array.from({ length: 50 }, (_, i) => ({
      id: i,
      delay: Math.random() * 500,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)] ?? "#FFD700",
      startX: Math.random() * 350,
    }));
  }, []);

  return (
    <View style={styles.confettiContainer} pointerEvents="none">
      {pieces.map((p) => (
        <ConfettiPiece key={p.id} delay={p.delay} color={p.color} startX={p.startX} styles={styles} />
      ))}
    </View>
  );
}
