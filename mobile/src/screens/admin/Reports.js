import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { Chips, Empty, ErrorText, Field, styles } from '../../ui'
import { useData } from './kit'
import Report from './Report'

const SECTIONS = [['overview', 'Overview'], ['sales', 'Sales'], ['orders', 'Orders'], ['products', 'Products'], ['customers', 'Customers'], ['preorders', 'Pre-orders'], ['bulk', 'Bulk orders'], ['inventory', 'Inventory']].map(([key, label]) => ({ key, label }))
const RANGES = [['today', 'Today'], ['yesterday', 'Yesterday'], ['last7', 'Last 7 days'], ['last30', 'Last 30 days'], ['thisMonth', 'This month'], ['lastMonth', 'Last month'], ['custom', 'Custom']].map(([key, label]) => ({ key, label }))

function Result({ path, version }) {
  const { data, error, loading } = useData(path, version)
  return <ScrollView contentContainerStyle={styles.list}>
    <ErrorText>{error}</ErrorText>
    {loading ? <Empty loading /> : data && <Report data={data} />}
  </ScrollView>
}

export default function Reports({ version }) {
  const [section, setSection] = useState('overview')
  const [range, setRange] = useState('last7')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const custom = range === 'custom'
  const ready = !custom || (/^\d{4}-\d\d-\d\d$/.test(from) && /^\d{4}-\d\d-\d\d$/.test(to))
  const query = custom ? `range=custom&from=${from}&to=${to}` : `range=${range}`
  return <View style={styles.screen}>
    <Chips items={SECTIONS} value={section} onChange={setSection} />
    <Chips items={RANGES} value={range} onChange={setRange} />
    {custom && <View style={{ paddingHorizontal: 12 }}>
      <Field label="From (YYYY-MM-DD)" value={from} onChangeText={setFrom} />
      <Field label="To (YYYY-MM-DD)" value={to} onChangeText={setTo} />
    </View>}
    {ready && <Result path={`/admin/reports/${section}?${query}`} version={version} />}
  </View>
}
