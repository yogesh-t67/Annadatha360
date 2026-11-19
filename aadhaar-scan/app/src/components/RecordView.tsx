import { Image, StyleSheet, Text, View } from 'react-native';

import type { RecordOut } from '../api';
import { formatDateTime } from '../format';
import { colors, font, space } from '../theme';
import { CardImage, QrBadge, Row, Section } from './ui';

/** Every detail of a saved card. Shown on the Done screen and the record screen. */
export function RecordView({ record }: { record: RecordOut }) {
  return (
    <View>
      <View style={styles.top}>
        {record.photo ? (
          <Image source={{ uri: record.photo }} style={styles.photo} accessibilityLabel="Card holder's photo" />
        ) : null}
        <View style={{ flex: 1, gap: space.sm }}>
          <Text style={styles.name}>{record.name}</Text>
          <QrBadge check={record.qr_check} />
          {record.qr_mismatch ? <Text style={styles.warn}>The details differ from the card's QR.</Text> : null}
        </View>
      </View>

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
      {record.qr_signed_by ? <Row label="QR signed by" value={record.qr_signed_by} /> : null}

      {record.front_image || record.back_image ? (
        <Section title="Card photos">
          {record.front_image ? <Text style={styles.caption}>Front</Text> : null}
          <CardImage uri={record.front_image} />
          {record.back_image ? <Text style={styles.caption}>Back</Text> : null}
          <CardImage uri={record.back_image} />
        </Section>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', gap: space.lg, alignItems: 'center', marginBottom: space.lg },
  photo: { width: 96, height: 120, borderRadius: 8, backgroundColor: colors.surface },
  name: { fontSize: font.title, fontWeight: '800', color: colors.text },
  warn: { color: colors.amber, fontSize: font.small, fontWeight: '600' },
  caption: { fontSize: font.label, fontWeight: '700', color: colors.muted, marginBottom: space.xs, marginTop: space.lg },
});
