import { Modal, Text, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { Button, styles } from '../../ui'
import { KeyboardScroll } from '../../keyboard'

// A full-screen form over the current list. The Android back button closes it.
export default function Sheet({ title, onClose, children }) {
  return <Modal animationType="slide" onRequestClose={onClose}>
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <KeyboardScroll contentContainerStyle={styles.list}>
          <View style={styles.row}><Text style={[styles.title, { flex: 1 }]}>{title}</Text><Button outline title="Close" onPress={onClose} /></View>
          {children}
        </KeyboardScroll>
      </SafeAreaView>
    </SafeAreaProvider>
  </Modal>
}
