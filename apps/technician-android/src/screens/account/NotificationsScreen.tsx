import React, { useEffect, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { colors, LcwBadge, LcwCard } from '../../components/LcwUi';
import { CachedNotificationRow, offlineDb } from '../../database/sqlite';

export function NotificationsScreen() {
  const [items, setItems] = useState<CachedNotificationRow[]>([]);

  useEffect(() => {
    offlineDb.getCachedNotifications().then(setItems);
  }, []);

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <LcwCard>
            <Text style={styles.empty}>No notifications cached yet.</Text>
          </LcwCard>
        }
        renderItem={({ item }) => (
          <LcwCard>
            <LcwBadge text={item.type} />
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.msg}>{item.message}</Text>
            <Text style={styles.date}>
              {new Date(item.created_at).toLocaleString()}
            </Text>
          </LcwCard>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.LIGHT_BACKGROUND },
  list: { padding: 16 },
  title: { fontSize: 15, fontWeight: '700', color: colors.PRIMARY_NAVY, marginTop: 8 },
  msg: { fontSize: 13, color: colors.TEXT_BODY, marginTop: 4 },
  date: { fontSize: 11, color: colors.TEXT_MUTED, marginTop: 6 },
  empty: { fontSize: 13, color: colors.TEXT_MUTED, textAlign: 'center' },
});
