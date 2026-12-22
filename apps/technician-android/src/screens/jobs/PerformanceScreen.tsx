import React, {useCallback, useEffect, useState} from 'react';
import {Text, View, StyleSheet} from 'react-native';
import {LcwScreenContainer, LcwCard, LcwButton, colors} from '../../components/LcwUi';
import {offlineDb, CachedJobRow} from '../../database/sqlite';
import {syncEngine} from '../../sync/sync-engine';

export function PerformanceScreen({navigation}: {navigation:any}) {
  const [jobs,setJobs]=useState<CachedJobRow[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const load=useCallback(async()=>{try {setJobs(await offlineDb.getCachedJobs());}catch{setError('Could not read saved work.');}},[]);
  useEffect(()=>{void load(); return syncEngine.subscribe(()=>{void load();});},[load]);
  const refresh=async()=>{if(busy)return;setBusy(true);setError('');try {const result=await syncEngine.syncNow({scope:'jobs',push:false});if(result.skippedOffline||result.failed>0)setError('Showing saved work. Refresh did not complete.');await load();}catch{setError('Could not refresh. Showing saved work.');}finally{setBusy(false);}};
  const completed=jobs.filter(j=>j.status==='COMPLETED').length;
  const inProgress=jobs.filter(j=>j.status==='IN_PROGRESS').length;
  return <LcwScreenContainer><View style={styles.hero}><Text style={styles.heroTitle}>My performance</Text><Text style={styles.heroSub}>Assigned work · saved records</Text></View><LcwCard><View style={styles.row}>{[['Assigned',jobs.length],['In progress',inProgress],['Completed',completed]].map(([label,count])=><View key={label} style={styles.stat}><Text style={styles.value}>{count}</Text><Text style={styles.label}>{label}</Text></View>)}</View><LcwButton title="Refresh" onPress={refresh} loading={busy}/>{error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}</LcwCard><LcwCard><Text style={styles.title}>Work history</Text>{jobs.filter(j=>j.status==='COMPLETED').slice(0,5).map(j=><View key={j.id} style={styles.job}><Text style={styles.title}>{j.title}</Text><Text style={styles.label}>{j.job_code} · {j.project_code}</Text><LcwButton title="View details" variant="outline" onPress={()=>navigation.navigate('JobDetails',{jobId:j.id})}/></View>)}{completed===0&&<Text style={styles.label}>No completed jobs in the saved list.</Text>}<LcwButton title="View all history" onPress={()=>navigation.navigate('MyAssignedJobs',{initialHistory:true})}/></LcwCard></LcwScreenContainer>;
}
const styles=StyleSheet.create({hero:{backgroundColor:'#165379',borderRadius:16,padding:18,marginBottom:12},heroTitle:{color:'#FFFFFF',fontSize:24,fontWeight:'800'},heroSub:{color:'#D3EAF5',marginTop:5,fontSize:13},row:{flexDirection:'row',gap:6},stat:{flex:1,backgroundColor:'#F0F5F8',borderRadius:9,padding:10,alignItems:'center'},value:{fontSize:23,color:colors.PRIMARY_NAVY,fontWeight:'800'},label:{color:colors.TEXT_MUTED,fontSize:12},title:{fontSize:16,fontWeight:'700',color:colors.PRIMARY_NAVY},job:{borderTopWidth:1,borderColor:'#DCE7EE',paddingVertical:12,marginTop:8},error:{color:colors.ACCENT_RED,marginTop:10}});
