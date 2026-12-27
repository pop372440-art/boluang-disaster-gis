import type { Metadata } from 'next';
import dictionary from '@/public/open-data/data-dictionary.json';
import { DetailRow, DocumentPage, SummaryGrid } from '../_components/document-page';

export const metadata: Metadata = { title: 'พจนานุกรมข้อมูล | Open Data บ่อหลวง' };

const datasetTitles: Record<string, string> = {
  'boluang-public-incidents': 'ข้อมูลสรุปการรับแจ้งเหตุสาธารณะ',
  'boluang-boundary': 'ขอบเขตตำบลบ่อหลวง',
  'boluang-village-boundaries': 'ขอบเขต 13 หมู่บ้าน',
  'boluang-landslide-susceptibility': 'พื้นที่ความไวต่อดินถล่ม',
};

type DictionaryDataset = {
  fields?: Record<string, string>;
  excluded_fields?: string[];
  geometry?: string[];
  crs?: string;
  use_level?: string;
};

export default function DataDictionaryPage() {
  const datasets = Object.entries(dictionary.datasets) as Array<[string, DictionaryDataset]>;
  return (
    <DocumentPage eyebrow="Data Dictionary" title="พจนานุกรมข้อมูล" description="อธิบายความหมายของฟิลด์ รูปแบบข้อมูล ระดับการใช้งาน และรายการข้อมูลส่วนบุคคลที่ระบบตัดออกก่อนเผยแพร่" rawHref="/open-data/data-dictionary.json" rawFilename="boluang-data-dictionary.json">
      <SummaryGrid items={[
        { label: 'รุ่นพจนานุกรม', value: dictionary.dictionary_version },
        { label: 'จำนวนชุดข้อมูล', value: `${datasets.length} ชุด` },
        { label: 'ระบบพิกัด GIS', value: 'EPSG:4326' },
        { label: 'หลักการเผยแพร่', value: 'เปิดเผยเท่าที่จำเป็นและลดความละเอียดข้อมูล' },
      ]} />
      <section className="space-y-4" aria-labelledby="dictionary-title">
        <h2 id="dictionary-title" className="text-xl font-semibold">รายละเอียดฟิลด์</h2>
        {datasets.map(([datasetId, dataset]) => (
          <article key={datasetId} className="rounded-xl border border-slate-200 bg-white p-4 md:p-6">
            <h3 className="text-lg font-semibold">{datasetTitles[datasetId] ?? datasetId}</h3>
            <p className="mt-1 font-mono text-sm text-slate-600">{datasetId}</p>
            {dataset.fields ? (
              <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full table-fixed divide-y divide-slate-200 text-left text-base">
                  <thead className="bg-white"><tr><th className="px-4 py-3 font-bold text-slate-700">ชื่อฟิลด์</th><th className="px-4 py-3 font-bold text-slate-700">ความหมาย</th></tr></thead>
                  <tbody className="divide-y divide-slate-200">{Object.entries(dataset.fields).map(([field, meaning]) => <tr key={field}><th scope="row" className="w-2/5 px-2 py-3 font-mono text-sm md:px-4 text-teal-700">{field}</th><td className="px-2 py-3 leading-6 md:px-4 text-slate-800">{meaning}</td></tr>)}</tbody>
                </table>
              </div>
            ) : null}
            <dl className="mt-4">
              {dataset.geometry ? <DetailRow label="Geometry">{dataset.geometry.join(', ')}</DetailRow> : null}
              {dataset.crs ? <DetailRow label="ระบบพิกัด">{dataset.crs}</DetailRow> : null}
              {dataset.use_level ? <DetailRow label="ระดับการใช้งาน">{dataset.use_level}</DetailRow> : null}
              {dataset.excluded_fields ? <DetailRow label="ข้อมูลที่ตัดออก"><ul className="list-disc space-y-1 pl-5">{dataset.excluded_fields.map(field => <li key={field}>{field}</li>)}</ul></DetailRow> : null}
            </dl>
          </article>
        ))}
      </section>
    </DocumentPage>
  );
}

