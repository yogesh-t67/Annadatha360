import { View } from 'react-native';

import type { RecordOut } from '../api';
import { formatDateTime } from '../format';
import { space } from '../theme';
import { DetailRow, DigitalCard, FadeIn, SectionCard } from './premium';

/** Every detail of a saved card (details only: no photos are kept): a digital card on top, then grouped details. */
export function RecordView({ record, delay = 0 }: { record: RecordOut; delay?: number }) {
  return (
    <View style={{ gap: space.lg }}>
      <FadeIn delay={delay}>
        <DigitalCard name={record.name} number={record.number} dob={record.dob} gender={record.gender} />
      </FadeIn>
      <FadeIn delay={delay + 80}>
        <SectionCard title="Person" icon="person-outline">
          <DetailRow label="Father / guardian" value={record.care_of} />
          <DetailRow label="Date of birth" value={record.dob} />
          <DetailRow label="Gender" value={record.gender} />
          <DetailRow label="Mobile" value={record.mobile} last />
        </SectionCard>
      </FadeIn>
      <FadeIn delay={delay + 160}>
        <SectionCard title="Address" icon="home-outline">
          <DetailRow label="Address" value={record.address} />
          <DetailRow label="District" value={record.district} />
          <DetailRow label="State" value={record.state} />
          <DetailRow label="Pincode" value={record.pincode} last />
        </SectionCard>
      </FadeIn>
      <FadeIn delay={delay + 240}>
        <SectionCard title="Scan" icon="scan-outline">
          <DetailRow label="Scanned" value={formatDateTime(record.created_at)} />
          <DetailRow label="Scanned by" value={record.scanned_by?.name} last={!record.notes} />
          {record.notes ? <DetailRow label="Notes" value={record.notes} last /> : null}
        </SectionCard>
      </FadeIn>
    </View>
  );
}
