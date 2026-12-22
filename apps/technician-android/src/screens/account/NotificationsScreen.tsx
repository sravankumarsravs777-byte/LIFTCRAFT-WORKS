import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  colors,
  LcwBadge,
  LcwCard,
  useLcwResponsiveLayout,
} from '../../components/LcwUi';
import { CachedNotificationRow, offlineDb } from '../../database/sqlite';
import { mobileApiFetch } from '../../services/api-client';
import { syncEngine } from '../../sync/sync-engine';

export function NotificationsScreen() {
  const { t } = useTranslation();
  const { contentWidth, gutter } = useLcwResponsiveLayout();
  const [items, setItems] = useState<CachedNotificationRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [unreadOnly,setUnreadOnly]=useState(false);
  const [notice,setNotice]=useState('');

  const load = useCallback(async () => {
    setItems(await offlineDb.getCachedNotifications());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function onRefresh() {
    if(refreshing)return;setRefreshing(true);setNotice('');
    try{const result=await syncEngine.syncNow({scope:'notifications',push:false});if(result.skippedOffline||result.failed>0)setNotice('Showing saved notifications. Refresh did not complete.');await load();}catch{setNotice('Could not refresh notifications.');}finally{setRefreshing(false);}
  }

  async function handleMarkRead(item: CachedNotificationRow) {
    if (Number(item.is_read) === 1) return;
    await offlineDb.markNotificationRead(item.id);
    setItems((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, is_read: 1 } : n)),
    );
    await mobileApiFetch(`/notifications/${item.id}/read`, {
      method: 'PATCH',
    }).catch(() => {});
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={unreadOnly ? items.filter(i=>Number(i.is_read)===0) : items}
        ListHeaderComponent={<View style={{marginBottom:12}}><View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}><Text style={{fontSize:23,fontWeight:'800',color:colors.PRIMARY_NAVY}}>Activity inbox</Text><TouchableOpacity accessibilityRole='button' disabled={refreshing} onPress={onRefresh}><Text style={{color:colors.SECONDARY_BLUE,fontWeight:'700',padding:10}}>Refresh</Text></TouchableOpacity></View><View style={{flexDirection:'row',gap:8,marginVertical:10}}>{[false,true].map(value=><TouchableOpacity key={String(value)} onPress={()=>setUnreadOnly(value)} accessibilityRole='tab' accessibilityState={{selected:unreadOnly===value}} style={{flex:1,borderRadius:10,padding:12,alignItems:'center',backgroundColor:unreadOnly===value?colors.SECONDARY_BLUE:'#FFFFFF'}}><Text style={{color:unreadOnly===value?'#FFFFFF':colors.PRIMARY_NAVY,fontWeight:'700'}}>{value?'Unread ('+items.filter(i=>Number(i.is_read)===0).length+')':'All'}</Text></TouchableOpacity>)}</View>{notice?<Text accessibilityRole='alert' style={{color:colors.ACCENT_RED}}>{notice}</Text>:null}</View>}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.list,
          { width: '100%', maxWidth: contentWidth, alignSelf: 'center', padding: gutter },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={
          <LcwCard>
            <Text style={styles.empty}>
              {t('account.notifications.empty')}
            </Text>
          </LcwCard>
        }
        renderItem={({ item }) => (
          <TouchableOpacity onPress={() => handleMarkRead(item)}>
            <LcwCard style={Number(item.is_read) === 0 ? styles.unreadCard : undefined}>
              <View style={styles.rowBetween}>
                <LcwBadge text={item.type} />
                {Number(item.is_read) === 0 && (
                  <Text style={styles.unreadPill}>
                    {t('account.notifications.newPill')}
                  </Text>
                )}
              </View>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.msg}>{item.message}</Text>
              <Text style={styles.date}>
                {new Date(item.created_at).toLocaleString()}
              </Text>
            </LcwCard>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.LIGHT_BACKGROUND },
  list: { flexGrow: 1 },
  unreadCard: {
    borderColor: colors.SECONDARY_BLUE,
    backgroundColor: '#F8FAFF',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  unreadPill: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.SECONDARY_BLUE,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    marginTop: 8,
  },
  msg: { fontSize: 13, color: colors.TEXT_BODY, marginTop: 4 },
  date: { fontSize: 11, color: colors.TEXT_MUTED, marginTop: 6 },
  empty: { fontSize: 13, color: colors.TEXT_MUTED, textAlign: 'center' },
});

