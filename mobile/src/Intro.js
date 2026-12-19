// Opening animation: the cart drives in, the Janai logo rises under it, then the app fades in.
import { useEffect, useState } from 'react'
import { Animated, Easing, StyleSheet } from 'react-native'
import * as SplashScreen from 'expo-splash-screen'

SplashScreen.preventAutoHideAsync().catch(() => {})

export default function Intro({ onDone }) {
  const [anim] = useState(() => ({ cart: new Animated.Value(0), logo: new Animated.Value(0), out: new Animated.Value(1) }))

  useEffect(() => {
    const move = (value, toValue, duration, easing = Easing.out(Easing.cubic)) => Animated.timing(value, { toValue, duration, easing, useNativeDriver: true })
    const run = Animated.sequence([
      move(anim.cart, 1, 800, Easing.out(Easing.back(1.4))),
      move(anim.logo, 1, 500),
      Animated.delay(600),
      move(anim.out, 0, 300),
    ])
    run.start(({ finished }) => { if (finished) onDone() })
    return () => run.stop()
  }, [anim, onDone])

  return <Animated.View style={[intro.screen, { opacity: anim.out }]} onLayout={() => SplashScreen.hideAsync().catch(() => {})}>
    <Animated.Image source={require('../assets/splash-icon.png')} resizeMode="contain"
      style={[intro.cart, { transform: [{ translateX: anim.cart.interpolate({ inputRange: [0, 1], outputRange: [-360, 0] }) }] }]} />
    <Animated.Image source={require('../assets/logo-full.png')} resizeMode="contain"
      style={[intro.logo, { opacity: anim.logo, transform: [{ translateY: anim.logo.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) }] }]} />
  </Animated.View>
}

const intro = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  cart: { width: 220, height: 220 },
  logo: { width: '82%', height: 110 },
})
