// "Pending → Confirmed": asks before an order's status changes, then confirms that it did.
import { useEffect, useState } from 'react'
import { Modal, StyleSheet, Text, View } from 'react-native'
import { Badge, Button, colors, customerName, shortId, statusLabel, styles } from './ui'

function Dialog({ order, status, onConfirm, onClose }) {
  const [state, setState] = useState('ask') // ask, saving, done
  const from = statusLabel(order.orderStatus)
  const [before] = useState(from)

  useEffect(() => {
    if (state !== 'done') return undefined
    const timer = setTimeout(onClose, 1600)
    return () => clearTimeout(timer)
  }, [state, onClose])

  async function confirm() {
    setState('saving')
    if (await onConfirm()) setState('done')
    else onClose() // the failure has its own message
  }

  return <Modal transparent animationType="fade" onRequestClose={state === 'saving' ? () => {} : onClose}>
    <View style={dialog.shade}>
      <View style={dialog.box}>
        <Text style={dialog.emoji}>{state === 'done' ? '✅' : status === 'cancelled' ? '⚠️' : '🔄'}</Text>
        <Text style={styles.title}>{state === 'done' ? 'Status updated' : 'Change status?'}</Text>
        <Text style={styles.muted}>{customerName(order)} · {shortId(order._id)}</Text>
        <View style={dialog.change}>
          <Badge text={before} />
          <Text style={dialog.arrow}>→</Text>
          <Badge text={statusLabel(status)} />
        </View>
        {(status === 'delivered' || status === 'cancelled') && state !== 'done' && <Text style={styles.error}>This cannot be undone.</Text>}
        {state !== 'done' && <View style={dialog.buttons}>
          <View style={dialog.button}><Button outline title="Not now" disabled={state === 'saving'} onPress={onClose} /></View>
          <View style={dialog.button}><Button danger={status === 'cancelled'} title={state === 'saving' ? 'Updating…' : 'Yes, change'} disabled={state === 'saving'} onPress={confirm} /></View>
        </View>}
      </View>
    </View>
  </Modal>
}

// `change(order, status)` saves and resolves true on success. Render `dialog` once in the screen.
export function useStatusDialog(change) {
  const [pending, setPending] = useState(null)
  const [close] = useState(() => () => setPending(null))
  return {
    ask: (order, status) => setPending({ order, status }),
    dialog: pending && <Dialog order={pending.order} status={pending.status} onClose={close} onConfirm={() => change(pending.order, pending.status)} />,
  }
}

const dialog = StyleSheet.create({
  shade: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  box: { alignSelf: 'stretch', backgroundColor: colors.white, borderRadius: 24, padding: 24, alignItems: 'center', gap: 8 },
  emoji: { fontSize: 44 },
  change: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 10, flexWrap: 'wrap', justifyContent: 'center' },
  arrow: { fontSize: 22, color: colors.muted },
  buttons: { flexDirection: 'row', gap: 10, alignSelf: 'stretch', marginTop: 8 },
  button: { flex: 1 },
})
