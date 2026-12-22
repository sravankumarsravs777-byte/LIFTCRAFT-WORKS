import React from 'react';
import { useTranslation } from 'react-i18next';
import { Image, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { BusinessDivision, LCW_BRAND, VerificationStatus } from '@lcw/shared';
import { colors } from '../components/LcwUi';
import { useAppLanguage } from '../i18n/language-context';
import { useTechnicianAuth } from '../services/auth-context';
import { DocumentUploadScreen } from '../screens/auth/DocumentUploadScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { ProfileDetailsScreen } from '../screens/auth/ProfileDetailsScreen';
import { RegistrationScreen } from '../screens/auth/RegistrationScreen';
import { SplashScreen } from '../screens/auth/SplashScreen';
import { VerificationStatusScreen } from '../screens/auth/VerificationStatusScreen';
import { PerformanceScreen } from '../screens/jobs/PerformanceScreen';
import { DashboardScreen } from '../screens/jobs/DashboardScreen';
import { CustomersScreen } from '../screens/jobs/CustomersScreen';
import { JobDetailsScreen } from '../screens/jobs/JobDetailsScreen';
import { MyAssignedJobsScreen } from '../screens/jobs/MyAssignedJobsScreen';
import { SiteDetailsScreen } from '../screens/jobs/SiteDetailsScreen';
import { SiteVisitsScreen } from '../screens/jobs/SiteVisitsScreen';
import { CctvSecurityScreen } from '../screens/divisions/CctvSecurityScreen';
import { ElectricalScreen } from '../screens/divisions/ElectricalScreen';
import { ElevatorsScreen } from '../screens/divisions/ElevatorsScreen';
import { GpsCheckInScreen } from '../screens/field/GpsCheckInScreen';
import { GpsCheckOutScreen } from '../screens/field/GpsCheckOutScreen';
import { MaintenanceChecklistScreen } from '../screens/field/MaintenanceChecklistScreen';
import { PhotoUploadScreen } from '../screens/field/PhotoUploadScreen';
import { QrScannerScreen } from '../screens/field/QrScannerScreen';
import { ReportsScreen } from '../screens/field/ReportsScreen';
import { SiteReportScreen } from '../screens/field/SiteReportScreen';
import { UploadHubScreen } from '../screens/field/UploadHubScreen';
import { WorkProgressScreen } from '../screens/field/WorkProgressScreen';
import { MaterialRequestScreen } from '../screens/materials/MaterialRequestScreen';
import { LanguageSettingsScreen } from '../screens/account/LanguageSettingsScreen';
import { NotificationsScreen } from '../screens/account/NotificationsScreen';
import { OfflineSyncStatusScreen } from '../screens/account/OfflineSyncStatusScreen';
import { ProfileScreen } from '../screens/account/ProfileScreen';
import { PaymentSlipsScreen } from '../screens/account/PaymentSlipsScreen';
import { SettingsScreen } from '../screens/account/SettingsScreen';

const Stack = createNativeStackNavigator();

const headerOptions = {
  headerStyle: { backgroundColor: colors.PRIMARY_NAVY },
  headerTintColor: colors.WHITE,
  headerTitleStyle: { fontWeight: '700' as const },
};

function BrandHeaderTitle() {
  return (
    <View style={styles.brandHeader}>
      <View style={styles.brandIconWrap}>
        <Image
          source={require('../assets/lcw-app-icon.png')}
          style={styles.brandIcon}
          resizeMode="contain"
          accessibilityLabel={LCW_BRAND.COMPANY_NAME}
        />
      </View>
      <Text style={styles.brandHeaderText}>{LCW_BRAND.COMPANY_NAME}</Text>
    </View>
  );
}

const renderBrandHeaderTitle = () => <BrandHeaderTitle />;

export function RootNavigator() {
  const { session, initializing } = useTechnicianAuth();
  const { t } = useTranslation();
  const { language } = useAppLanguage();

  if (initializing) {
    return <SplashScreen />;
  }

  const isVerifiedActive =
    session?.verificationStatus === VerificationStatus.VERIFIED &&
    session?.isActive;

  return (
    <NavigationContainer>
      <Stack.Navigator key={`nav-${language}`} screenOptions={headerOptions}>
        {!session ? (
          <>
            <Stack.Screen
              name="Login"
              component={LoginScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="Registration"
              component={RegistrationScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="LanguageSettings"
              component={LanguageSettingsScreen}
              options={{ title: t('nav.languageSettings') }}
            />
          </>
        ) : !isVerifiedActive ? (
          <>
            <Stack.Screen
              name="VerificationStatus"
              component={VerificationStatusScreen}
              options={{
                title: LCW_BRAND.COMPANY_NAME,
                headerTitle: renderBrandHeaderTitle,
              }}
            />
            <Stack.Screen
              name="ProfileDetails"
              component={ProfileDetailsScreen}
              options={{ title: t('nav.profileDetails') }}
            />
            <Stack.Screen
              name="DocumentUpload"
              component={DocumentUploadScreen}
              options={{ title: t('nav.documentUpload') }}
            />
            <Stack.Screen
              name="LanguageSettings"
              component={LanguageSettingsScreen}
              options={{ title: t('nav.languageSettings') }}
            />
          </>
        ) : (
          <>
            <Stack.Screen
              name="Dashboard"
              component={DashboardScreen}
              options={{
                headerShown: false,
                title: LCW_BRAND.COMPANY_NAME,
                headerTitle: renderBrandHeaderTitle,
              }}
            />
            <Stack.Screen
              name="MyAssignedJobs"
              component={MyAssignedJobsScreen as any}
              options={({ route }: { route: any }) => ({
                title: route?.params?.screenTitle || t('nav.myAssignedJobs'),
              })}
            />
            <Stack.Screen name="Performance" component={PerformanceScreen as any} options={{title:'Performance'}} />
            <Stack.Screen
              name="SiteVisits"
              component={SiteVisitsScreen}
              options={{ title: t('nav.siteVisits') }}
            />
            <Stack.Screen
              name="CustomersDirectory"
              component={CustomersScreen}
              options={{ title: t('nav.customers') }}
            />
            {session?.specializations?.includes(BusinessDivision.LIFTS_ELEVATORS) && (
            <Stack.Screen
              name="ElevatorsModule"
              component={ElevatorsScreen}
              options={{ title: t('nav.elevators') }}
            />
            )}
            {session?.specializations?.includes(BusinessDivision.CCTV_SECURITY) && (
            <Stack.Screen
              name="CctvSecurityModule"
              component={CctvSecurityScreen}
              options={{ title: t('nav.cctvSecurity') }}
            />
            )}
            {session?.specializations?.includes(BusinessDivision.ELECTRICAL) && (
            <Stack.Screen
              name="ElectricalModule"
              component={ElectricalScreen}
              options={{ title: t('nav.electrical') }}
            />
            )}
            <Stack.Screen
              name="QrScanner"
              component={QrScannerScreen}
              options={{ title: t('nav.qrScanner') }}
            />
            <Stack.Screen
              name="UploadHub"
              component={UploadHubScreen}
              options={{ title: t('nav.uploadHub') }}
            />
            <Stack.Screen
              name="Reports"
              component={ReportsScreen}
              options={{ title: t('nav.reports') }}
            />
            <Stack.Screen
              name="JobDetails"
              component={JobDetailsScreen as any}
              options={{ title: t('nav.jobDetails') }}
            />
            <Stack.Screen
              name="SiteDetails"
              component={SiteDetailsScreen as any}
              options={{ title: t('nav.siteDetails') }}
            />
            <Stack.Screen
              name="GpsCheckIn"
              component={GpsCheckInScreen as any}
              options={{ title: t('nav.gpsCheckIn') }}
            />
            <Stack.Screen
              name="GpsCheckOut"
              component={GpsCheckOutScreen as any}
              options={{ title: t('nav.gpsCheckOut') }}
            />
            <Stack.Screen
              name="WorkProgress"
              component={WorkProgressScreen as any}
              options={{ title: t('nav.workProgress') }}
            />
            <Stack.Screen
              name="MaintenanceChecklist"
              component={MaintenanceChecklistScreen as any}
              options={{ title: t('nav.maintenanceChecklist') }}
            />
            <Stack.Screen
              name="PhotoUpload"
              component={PhotoUploadScreen as any}
              options={{ title: t('nav.photoUpload') }}
            />
            <Stack.Screen
              name="MaterialRequest"
              component={MaterialRequestScreen as any}
              options={{ title: t('nav.materialRequest') }}
            />
            <Stack.Screen
              name="SiteReport"
              component={SiteReportScreen as any}
              options={{ title: t('nav.siteReport') }}
            />
            <Stack.Screen
              name="Notifications"
              component={NotificationsScreen}
              options={{ title: t('nav.notifications') }}
            />
            <Stack.Screen name="PaymentSlips" component={PaymentSlipsScreen as any} options={{ title: t('nav.paymentSlips') }} />
            <Stack.Screen
              name="Profile"
              component={ProfileScreen}
              options={{ title: t('nav.profileTitle') }}
            />
            <Stack.Screen
              name="Settings"
              component={SettingsScreen}
              options={{ title: t('dashboard.tiles.settings') }}
            />
            <Stack.Screen
              name="LanguageSettings"
              component={LanguageSettingsScreen}
              options={{ title: t('nav.languageSettings') }}
            />
            <Stack.Screen
              name="OfflineSyncStatus"
              component={OfflineSyncStatusScreen}
              options={{ title: t('nav.offlineSyncStatus') }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandIconWrap: {
    backgroundColor: colors.WHITE,
    borderRadius: 6,
    padding: 2,
  },
  brandIcon: {
    width: 24,
    height: 24,
  },
  brandHeaderText: {
    color: colors.WHITE,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
});

