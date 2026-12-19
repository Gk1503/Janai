import { FlatList, RefreshControl, Text, View } from 'react-native'
import { useList } from '../useList'
import { Empty, ErrorText, formatDateTime, styles } from '../ui'

export default function Activity({ version }) {
  const list = useList('/activity?limit=50', 'activities', version)
  return <FlatList style={styles.screen} data={list.items} keyExtractor={(entry) => String(entry.id)} contentContainerStyle={styles.list}
    refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} />}
    ListHeaderComponent={<ErrorText>{list.error}</ErrorText>}
    ListEmptyComponent={<Empty loading={list.loading} message="Nothing yet." />}
    renderItem={({ item }) => <View style={styles.card}>
      <Text style={styles.strong}>{item.title}</Text>
      {!!item.message && <Text style={styles.text}>{item.message}</Text>}
      <Text style={styles.muted}>{formatDateTime(item.at)}</Text>
    </View>} />
}
