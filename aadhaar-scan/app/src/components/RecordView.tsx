import { StyleSheet, Text, View } from 'react-native';

import type { RecordOut } from '../api';
import { formatDateTime } from '../format';
import { colors, font, space } from '../theme';
import { Row } from './ui';

/** Every detail of a saved card (details only: no photos are kept). Shown on the Done screen and the record screen. */
export function RecordView({ record }: { record: RecordOut }) {
  return (
    <View>
      <Text style={styles.name}>{record.name}</Text>
      <Row label="Aadhaar number" value={record.number} big />
      <Row label="Father / guardian (care of)" value={record.care_of} />
      <Row label="Date of birth" value={record.dob} />
      <Row label="Gender" value={record.gender} />
      <Row label="Address" value={record.address} />
      <Row label="District" value={record.district} />
      <Row label="State" value={record.state} />
      <Row label="Pincode" value={record.pincode} />
      {record.mobile ? <Row label="Mobile" value={record.mobile} /> : null}
      {record.notes ? <Row label="Notes" value={record.notes} /> : null}
      <Row label="Scanned" value={formatDateTime(record.created_at)} />
      {record.scanned_by ? <Row label="Scanned by" value={record.scanned_by.name} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: font.title, fontWeight: '800', color: colors.text, marginBottom: space.lg },
});
