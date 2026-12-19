import { useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { TUNES, currentTune, loadTune, openPhoneSounds, playTune, setTune } from './ringtone'
import { Button, colors, styles } from './ui'

export default function RingtonePicker() {
  const [tune, setChosen] = useState(currentTune())
  useEffect(() => { loadTune().then(setChosen) }, [])

  function choose(value) {
    setTune(value)
    setChosen(value)
    playTune(value)
  }

  return <View style={styles.card}>
    <Text style={styles.strong}>🔊 New order ringtone</Text>
    <Text style={styles.muted}>For this phone. Tap one to hear it.</Text>
    {TUNES.map(([value, label]) => <Pressable key={value} onPress={() => choose(value)} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, borderRadius: 12, borderWidth: 2, borderColor: tune === value ? colors.green : colors.line, backgroundColor: tune === value ? colors.greenSoft : colors.white }}>
      <Text style={styles.text}>{label}</Text>
      <Text style={{ color: colors.green, fontSize: 18 }}>{tune === value ? '✔' : ''}</Text>
    </Pressable>)}
    <Text style={styles.muted}>{tune === 'phone' ? 'Pick any ringtone or your own audio file under “Sound”.' : 'This plays while the app is open. When it is in the background, the phone plays the sound set below.'}</Text>
    <Button outline title="⚙️  Phone notification sound" onPress={openPhoneSounds} />
  </View>
}
