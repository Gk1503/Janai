import { useState } from 'react'
import { Text, View } from 'react-native'
import { KeyboardScroll } from '../../keyboard'
import api from '../../api'
import { Badge, Button, Chips, Empty, ErrorText, Field, formatDateTime, styles } from '../../ui'
import { Choice, Section, opt, useData } from './kit'
import Report from './Report'
import { useSave } from './useSave'

const TABS = opt(['Overview', 'Stock levels', 'Movements', 'Reports'])
const STATUS = [{ key: '', label: 'All' }, { key: 'healthy', label: 'Healthy' }, { key: 'lowStock', label: 'Low' }, { key: 'outOfStock', label: 'Out of stock' }, { key: 'unconfigured', label: 'No minimum' }]
const TYPES = [{ key: '', label: 'All' }, { key: 'add', label: 'Added' }, { key: 'remove', label: 'Removed' }, { key: 'set_exact', label: 'Set exact' }]
const REPORTS = [{ key: 'summary', label: 'Summary' }, { key: 'staff', label: 'By staff' }, { key: 'products', label: 'By product' }]

function Pager({ page, pages, onChange }) {
  if (!(pages > 1)) return null
  return <View style={styles.row}>
    <Button outline title="Previous" disabled={page <= 1} onPress={() => onChange(page - 1)} />
    <Text style={styles.muted}>Page {page} of {pages}</Text>
    <Button outline title="Next" disabled={page >= pages} onPress={() => onChange(page + 1)} />
  </View>
}

function StockRow({ row, canEdit, onSaved }) {
  const [value, setValue] = useState(null)
  const { busy, error, setError, save } = useSave()
  function submit() {
    if (!value.trim() || !(Number(value) >= 0)) return setError('Enter 0 or more.')
    save(async () => {
      await api.patch(`/stock/${row.productId}/variations/${row.variationId}/threshold`, { minStockThreshold: Number(value) })
      setValue(null)
      onSaved()
    })
  }
  return <Section title={row.productName}>
    <View style={styles.row}><Text style={styles.text}>{row.variationLabel} · {row.stock} {row.unit}</Text><Badge text={STATUS.find((item) => item.key === row.status)?.label || row.status} /></View>
    <Text style={styles.muted}>{row.category} · minimum {row.minStockThreshold > 0 ? `${row.minStockThreshold} ${row.unit}` : 'not set'}</Text>
    {canEdit && (value === null ? <Button outline title="Set minimum" onPress={() => setValue(String(row.minStockThreshold || 0))} /> : <>
      <Field label={`Minimum (${row.unit})`} value={value} onChangeText={setValue} keyboardType="decimal-pad" />
      <ErrorText>{error}</ErrorText>
      <Button title={busy ? 'Saving…' : 'Save minimum'} disabled={busy} onPress={submit} />
    </>)}
  </Section>
}

export default function Inventory({ can, version }) {
  const [tab, setTab] = useState('Overview')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [type, setType] = useState('')
  const [page, setPage] = useState(1)
  const [report, setReport] = useState('summary')
  const [from, setFrom] = useState(() => new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10))
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10))
  const text = encodeURIComponent(search.trim())
  const path = tab === 'Overview' ? '/inventory/overview'
    : tab === 'Stock levels' ? `/stock?limit=30&page=${page}&search=${text}${status ? `&status=${status}` : ''}`
      : tab === 'Movements' ? `/stock/movements?limit=30&page=${page}&productName=${text}${type ? `&type=${type}` : ''}`
        : `/stock/reports/${report}?from=${from}&to=${to}${report === 'products' ? `&page=${page}&limit=20` : ''}`
  const { data, error, loading, reload } = useData(path, version)
  const reset = (setter) => (value) => { setter(value); setPage(1) }

  return <View style={styles.screen}>
    <Chips items={TABS} value={tab} onChange={reset(setTab)} />
    <KeyboardScroll contentContainerStyle={styles.list}>
      {(tab === 'Stock levels' || tab === 'Movements') && <Field label="Search product" value={search} onChangeText={reset(setSearch)} />}
      {tab === 'Stock levels' && <Choice value={status} options={STATUS} onChange={reset(setStatus)} />}
      {tab === 'Movements' && <Choice value={type} options={TYPES} onChange={reset(setType)} />}
      {tab === 'Reports' && <>
        <Choice value={report} options={REPORTS} onChange={reset(setReport)} />
        <Field label="From (YYYY-MM-DD)" value={from} onChangeText={reset(setFrom)} />
        <Field label="To (YYYY-MM-DD)" value={to} onChangeText={reset(setTo)} />
      </>}
      <ErrorText>{error}</ErrorText>
      {loading && <Empty loading />}
      {data && (tab === 'Overview' || tab === 'Reports') && <Report data={data} />}
      {tab === 'Stock levels' && data?.rows?.map((row) => <StockRow key={`${row.productId}:${row.variationId}`} row={row} canEdit={can('products:manage')} onSaved={reload} />)}
      {tab === 'Movements' && data?.movements?.map((row, index) => <Section key={row._id || index} title={row.productName}>
        <Text style={styles.text}>{row.previousStock} → {row.newStock} {row.unit}{row.variationLabel && row.variationLabel !== 'Default' ? ` · ${row.variationLabel}` : ''}</Text>
        <Text style={styles.muted}>{row.reason} · {row.actor?.name} · {formatDateTime(row.createdAt)}</Text>
      </Section>)}
      {(tab === 'Stock levels' || tab === 'Movements') && data && !(data.rows || data.movements)?.length && <Empty message="Nothing found." />}
      {data && <Pager page={page} pages={data.pages || data.totalPages} onChange={setPage} />}
    </KeyboardScroll>
  </View>
}
