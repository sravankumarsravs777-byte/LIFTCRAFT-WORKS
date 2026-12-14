import { LCWPageLoader } from '../components/loaders/LcwLoaders';

export default function CrmLoading() {
  return (
    <LCWPageLoader
      size="md"
      backgroundMode="light-grey"
      message="Loading LCW CRM workspace..."
    />
  );
}
