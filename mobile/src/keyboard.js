// Keeps the field being typed in above the keyboard: a focused field scrolls to the top of its screen.
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Keyboard, ScrollView, View, useWindowDimensions } from 'react-native'

const Reveal = createContext(() => {})
export const useReveal = () => useContext(Reveal)

export function KeyboardScroll({ children, contentContainerStyle, ...props }) {
  const scroll = useRef(null)
  const content = useRef(null)
  const timer = useRef(null)
  const [typing, setTyping] = useState(false)
  const { height } = useWindowDimensions()

  useEffect(() => {
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false))
    return () => { hidden.remove(); clearTimeout(timer.current) }
  }, [])

  function reveal(field) {
    setTyping(true)
    clearTimeout(timer.current)
    // Once the keyboard is up and the extra space below exists, so the last field can scroll too.
    timer.current = setTimeout(() => {
      if (field && content.current) field.measureLayout(content.current, (x, y) => scroll.current?.scrollTo({ y: Math.max(0, y - 90), animated: true }), () => {})
    }, 250)
  }

  return <Reveal.Provider value={reveal}>
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }} {...props}>
      <View ref={content} collapsable={false} style={[{ flexGrow: 1 }, contentContainerStyle, typing && { paddingBottom: height * 0.55 }]}>{children}</View>
    </ScrollView>
  </Reveal.Provider>
}
