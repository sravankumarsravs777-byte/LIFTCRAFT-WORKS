import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { VerificationStatus } from '@lcw/shared';
import { colors } from '../components/LcwUi';
import { useTechnicianAuth } from '../services/auth-context';
import { DocumentUploadScreen } from '../screens/auth/DocumentUploadScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { ProfileDetailsScreen } from '../screens/auth/ProfileDetailsScreen';
import { RegistrationScreen } from '../screens/auth/RegistrationScreen';
import { SplashScreen } from '../screens/auth/SplashScreen';
import { VerificationStatusScreen } from '../screens/auth/VerificationStatusScreen';
import { DashboardScreen } from '../screens/jobs/DashboardScreen';
import { JobDetailsScreen } from '../screens/jobs/JobDetailsScreen';
import { MyAssignedJobsScreen } from '../screens/jobs/MyAssignedJobsScreen';
import { SiteDetailsScreen } from '../screens/jobs/SiteDetailsScreen';
import { GpsCheckInScreen } from '../screens/field/GpsCheckInScreen';
import { GpsCheckOutScreen } from '../screens/field/GpsCheckOutScreen';
import { MaintenanceChecklistScreen } from '../screens/field/MaintenanceChecklistScreen';
import { PhotoUploadScreen } from '../screens/field/PhotoUploadScreen';
import { SiteReportScreen } from '../screens/field/SiteReportScreen';
import { WorkProgressScreen } from '../screens/field/WorkProgressScreen';
import { MaterialRequestScreen } from '../screens/materials/MaterialRequestScreen';
import { NotificationsScreen } from '../screens/account/NotificationsScreen';
import { OfflineSyncStatusScreen } from '../screens/account/OfflineSyncStatusScreen';
import { ProfileScreen } from '../screens/account/ProfileScreen';

const Stack = createNativeStackNavigator();

const headerOptions = {
  headerStyle: { backgroundColor: colors.PRIMARY_NAVY },
  headerTintColor: colors.WHITE,
  headerTitleStyle: { fontWeight: '700' as const },
};

export function RootNavigator() {
  const { session, initializing } = useTechnicianAuth();

  if (initializing) {
    return <SplashScreen />;
  }

  const isVerifiedActive =
    session?.verificationStatus === VerificationStatus.VERIFIED &&
    session?.isActive;

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={headerOptions}>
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
              options={{ title: 'Technician Registration' }}
            />
          </>
        ) : !isVerifiedActive ? (
          <>
            <Stack.Screen
              name="VerificationStatus"
              component={VerificationStatusScreen}
              options={{ title: 'Verification Status' }}
            />
            <Stack.Screen
              name="ProfileDetails"
              component={ProfileDetailsScreen}
              options={{ title: 'Profile Photo & Details' }}
            />
            <Stack.Screen
              name="DocumentUpload"
              component={DocumentUploadScreen}
              options={{ title: 'KYC Document Upload' }}
            />
          </>
        ) : (
          <>
            <Stack.Screen
              name="Dashboard"
              component={DashboardScreen}
              options={{ title: 'LCW Technician' }}
            />
            <Stack.Screen
              name="MyAssignedJobs"
              component={MyAssignedJobsScreen}
              options={{ title: 'My Assigned Jobs' }}
            />
            <Stack.Screen
              name="JobDetails"
              component={JobDetailsScreen as any}
              options={{ title: 'Job Details' }}
            />
            <Stack.Screen
              name="SiteDetails"
              component={SiteDetailsScreen as any}
              options={{ title: 'Site Details' }}
            />
            <Stack.Screen
              name="GpsCheckIn"
              component={GpsCheckInScreen as any}
              options={{ title: 'GPS Check-In' }}
            />
            <Stack.Screen
              name="GpsCheckOut"
              component={GpsCheckOutScreen as any}
              options={{ title: 'GPS Check-Out' }}
            />
            <Stack.Screen
              name="WorkProgress"
              component={WorkProgressScreen as any}
              options={{ title: 'Work Progress' }}
            />
            <Stack.Screen
              name="MaintenanceChecklist"
              component={MaintenanceChecklistScreen as any}
              options={{ title: 'Maintenance Checklist' }}
            />
            <Stack.Screen
              name="PhotoUpload"
              component={PhotoUploadScreen as any}
              options={{ title: 'Photo Upload' }}
            />
            <Stack.Screen
              name="MaterialRequest"
              component={MaterialRequestScreen as any}
              options={{ title: 'Material Request' }}
            />
            <Stack.Screen
              name="SiteReport"
              component={SiteReportScreen as any}
              options={{ title: 'Site Report' }}
            />
            <Stack.Screen
              name="Notifications"
              component={NotificationsScreen}
              options={{ title: 'Notifications' }}
            />
            <Stack.Screen
              name="Profile"
              component={ProfileScreen}
              options={{ title: 'Technician Profile' }}
            />
            <Stack.Screen
              name="OfflineSyncStatus"
              component={OfflineSyncStatusScreen}
              options={{ title: 'Offline Sync Status' }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
