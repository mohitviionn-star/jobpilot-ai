import { Document, Link, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { Resume } from "@jobpilot/shared";

/**
 * ATS-friendly resume PDF: one column, real selectable text, standard font,
 * no tables or images (applicant-tracking systems read these reliably).
 * Built with @react-pdf/renderer (pure Node, no headless browser needed).
 */

const INK = "#0f172a";
const MUTED = "#475569";
const ACCENT = "#4338ca";

const s = StyleSheet.create({
  page: { paddingVertical: 34, paddingHorizontal: 40, fontFamily: "Helvetica", fontSize: 10, color: INK, lineHeight: 1.35 },
  name: { fontSize: 20, fontFamily: "Helvetica-Bold", lineHeight: 1.2, marginBottom: 3 },
  headline: { fontSize: 11, color: ACCENT, lineHeight: 1.3 },
  contact: { fontSize: 9, color: MUTED, marginTop: 4 },
  section: { marginTop: 12 },
  h2: { fontSize: 10.5, fontFamily: "Helvetica-Bold", color: ACCENT, textTransform: "uppercase", letterSpacing: 0.8, borderBottomWidth: 0.8, borderBottomColor: "#c7d2fe", paddingBottom: 2, marginBottom: 6 },
  roleRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  roleTitle: { fontFamily: "Helvetica-Bold", fontSize: 10.5 },
  roleMeta: { color: MUTED, fontSize: 9 },
  bulletRow: { flexDirection: "row", marginTop: 2, paddingRight: 6 },
  bulletDot: { width: 10 },
  bulletText: { flex: 1 },
  skills: { lineHeight: 1.5 },
  small: { fontSize: 9, color: MUTED },
});

function Bullet({ children }: { children: string }) {
  return (
    <View style={s.bulletRow} wrap={false}>
      <Text style={s.bulletDot}>•</Text>
      <Text style={s.bulletText}>{children}</Text>
    </View>
  );
}

function ResumeDocument({ r }: { r: Resume }) {
  const contact = [r.email, r.phone, r.location].filter(Boolean).join("  |  ");
  return (
    <Document title={`${r.full_name} - Resume`} author={r.full_name} creator="JobPilot AI">
      <Page size="A4" style={s.page}>
        <Text style={s.name}>{r.full_name}</Text>
        {r.headline ? <Text style={s.headline}>{r.headline}</Text> : null}
        {contact ? <Text style={s.contact}>{contact}</Text> : null}
        {r.links.length > 0 && (
          <Text style={s.contact}>
            {r.links.map((l, i) => (
              <Link key={l} src={l.startsWith("http") ? l : `https://${l}`} style={{ color: MUTED }}>
                {l}
                {i < r.links.length - 1 ? "  |  " : ""}
              </Link>
            ))}
          </Text>
        )}

        {r.summary ? (
          <View style={s.section}>
            <Text style={s.h2}>Summary</Text>
            <Text>{r.summary}</Text>
          </View>
        ) : null}

        {r.skills.length > 0 && (
          <View style={s.section}>
            <Text style={s.h2}>Skills</Text>
            <Text style={s.skills}>{r.skills.join("  •  ")}</Text>
          </View>
        )}

        {r.experience.length > 0 && (
          <View style={s.section}>
            <Text style={s.h2}>Experience</Text>
            {r.experience.map((e, i) => (
              <View key={`${e.company}-${i}`} wrap>
                <View style={s.roleRow} wrap={false}>
                  <Text style={s.roleTitle}>
                    {e.title} · {e.company}
                  </Text>
                  <Text style={s.roleMeta}>{[e.start_date, e.end_date].filter(Boolean).join(" – ")}</Text>
                </View>
                {e.location ? <Text style={s.small}>{e.location}</Text> : null}
                {e.bullets.map((b, j) => (
                  <Bullet key={j}>{b}</Bullet>
                ))}
              </View>
            ))}
          </View>
        )}

        {r.projects.length > 0 && (
          <View style={s.section}>
            <Text style={s.h2}>Projects</Text>
            {r.projects.map((p, i) => (
              <View key={`${p.name}-${i}`} style={{ marginTop: 4 }} wrap={false}>
                <Text style={s.roleTitle}>{p.name}</Text>
                <Text>{p.description}</Text>
                {p.technologies.length > 0 && <Text style={s.small}>{p.technologies.join(", ")}</Text>}
              </View>
            ))}
          </View>
        )}

        {r.education.length > 0 && (
          <View style={s.section}>
            <Text style={s.h2}>Education</Text>
            {r.education.map((ed, i) => (
              <View key={`${ed.institution}-${i}`} style={s.roleRow} wrap={false}>
                <Text>
                  <Text style={s.roleTitle}>{[ed.degree, ed.field].filter(Boolean).join(", ") || ed.institution}</Text>
                  {ed.degree || ed.field ? ` · ${ed.institution}` : ""}
                  {ed.grade ? ` · ${ed.grade}` : ""}
                </Text>
                <Text style={s.roleMeta}>{[ed.start_date, ed.end_date].filter(Boolean).join(" – ")}</Text>
              </View>
            ))}
          </View>
        )}

        {(r.certifications.length > 0 || r.languages.length > 0) && (
          <View style={s.section}>
            <Text style={s.h2}>Additional</Text>
            {r.certifications.length > 0 && <Text>Certifications: {r.certifications.join(", ")}</Text>}
            {r.languages.length > 0 && <Text>Languages: {r.languages.join(", ")}</Text>}
          </View>
        )}
      </Page>
    </Document>
  );
}

export async function renderResumePdf(resume: Resume): Promise<Buffer> {
  return renderToBuffer(<ResumeDocument r={resume} />);
}
