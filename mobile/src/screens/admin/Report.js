// Shows any report the server returns: figures as lines, lists as rows. Used by Reports and Inventory.
import { Text, View } from 'react-native'
import { formatDateTime, formatPrice, styles } from '../../ui'
import { Line, Section } from './kit'

const MONEY = /(value|sales|revenue|amount|spent|price|cost)$/i
const HIDDEN = /^(_?id|.*Id|range|tracked|truncated)$/
const title = (key) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (letter) => letter.toUpperCase())
const isPlain = (value) => value === null || typeof value !== 'object'

function format(key, value) {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'number') return MONEY.test(key) ? formatPrice(value) : value.toLocaleString('en-IN')
  return /^\d{4}-\d\d-\d\dT/.test(value) ? formatDateTime(value) : String(value)
}

function Fields({ data }) {
  return Object.entries(data).filter(([key]) => !HIDDEN.test(key)).map(([key, value]) => {
    if (isPlain(value)) return <Line key={key} label={title(key)} value={format(key, value)} />
    if (Array.isArray(value)) {
      if (!value.length) return null
      return <View key={key} style={{ gap: 4 }}>
        <Text style={styles.strong}>{title(key)}</Text>
        {value.slice(0, 100).map((row, index) => <View key={index} style={{ borderTopWidth: 1, borderColor: '#E3E8E4', paddingTop: 4 }}>
          {isPlain(row) ? <Text style={styles.text}>{format(key, row)}</Text> : <Fields data={row} />}
        </View>)}
      </View>
    }
    return <View key={key} style={{ gap: 4 }}><Text style={styles.strong}>{title(key)}</Text><Fields data={value} /></View>
  })
}

export default function Report({ data }) {
  const figures = Object.fromEntries(Object.entries(data).filter(([, value]) => isPlain(value)))
  return <>
    {Object.keys(figures).length > 0 && <Section><Fields data={figures} /></Section>}
    {Object.entries(data).filter(([key, value]) => !isPlain(value) && !HIDDEN.test(key)).map(([key, value]) => <Section key={key}><Fields data={{ [key]: value }} /></Section>)}
  </>
}
