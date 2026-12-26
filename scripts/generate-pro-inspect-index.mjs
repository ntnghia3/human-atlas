import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildProInspectIndex} from '../app/pro-inspect/classify.ts';
import {mirrorConceptData} from '../app/pro-inspect/mirror.ts';
import {
  computeIdealCameraOffsetFromNormal,
  computeRegionCentroidAndNormal,
} from '../app/pro-inspect/pins.ts';
import {encodeFaceRegionsRle} from '../app/pro-inspect/rle.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ATLAS_PATH = resolve(ROOT, 'public/models/atlas.json');
const DATA_DIR = resolve(ROOT, 'data/pro-inspect');
const PUBLIC_DIR = resolve(ROOT, 'public/pro-inspect');

const atlas = JSON.parse(readFileSync(ATLAS_PATH, 'utf8'));
const partById = new Map(atlas.parts.map(p => [p.id, p]));
const chunkBuffers = new Map();

function loadPartMesh(partId) {
  const part = partById.get(partId);
  if (!part) throw new Error(`Missing part ${partId} in atlas.json`);
  let buf = chunkBuffers.get(part.chunk);
  if (!buf) {
    const chunkPath = resolve(ROOT, 'public', atlas.chunks[part.chunk].url.replace(/^\//, ''));
    const raw = readFileSync(chunkPath);
    buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    chunkBuffers.set(part.chunk, buf);
  }
  const positions = new Float32Array(buf, part.positions, part.vertexCount * 3);
  const normals = new Int16Array(buf, part.normals, part.vertexCount * 3);
  const indices = new Uint32Array(buf, part.indices, part.indexCount);
  const triCount = Math.floor(indices.length / 3);
  return {part, positions, normals, indices, triCount};
}

function triCentroidAndNormal(positions, indices, t) {
  const i0 = indices[t * 3];
  const i1 = indices[t * 3 + 1];
  const i2 = indices[t * 3 + 2];
  const ax = positions[i0 * 3];
  const ay = positions[i0 * 3 + 1];
  const az = positions[i0 * 3 + 2];
  const bx = positions[i1 * 3];
  const by = positions[i1 * 3 + 1];
  const bz = positions[i1 * 3 + 2];
  const cx = positions[i2 * 3];
  const cy = positions[i2 * 3 + 1];
  const cz = positions[i2 * 3 + 2];
  const mx = (ax + bx + cx) / 3;
  const my = (ay + by + cy) / 3;
  const mz = (az + bz + cz) / 3;
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return {
    x: mx,
    y: my,
    z: mz,
    nx: nx / len,
    ny: ny / len,
    nz: nz / len,
  };
}

function attachPinsFromRegions(details, mesh, faceRegions, distance = 0.24) {
  return details.map(item => {
    if (item.regionCode <= 0) return item;
    const computed = computeRegionCentroidAndNormal(
      mesh.positions,
      mesh.indices,
      faceRegions,
      item.regionCode,
    );
    if (!computed) return item;
    return {
      ...item,
      pinLocalPos: computed.pinLocalPos,
      pinNormal: computed.pinNormal,
      idealCameraOffset: computeIdealCameraOffsetFromNormal(computed.pinNormal, distance),
    };
  });
}

function buildRightFemurStarter() {
  const mesh = loadPartMesh('FJ3365');
  const faceRegions = new Uint16Array(mesh.triCount);
  const bMin = mesh.part.bounds[0];
  const bMax = mesh.part.bounds[1];
  const minY = bMin[1];
  const maxY = bMax[1];
  const height = maxY - minY;
  const midX = (bMin[0] + bMax[0]) * 0.5;
  const midZ = (bMin[2] + bMax[2]) * 0.5;

  // Classify each triangle of the right femur into 8 anatomical regions
  for (let t = 0; t < mesh.triCount; t++) {
    const {x, y, z, nx, nz} = triCentroidAndNormal(mesh.positions, mesh.indices, t);
    const yn = (y - minY) / height;

    if (yn > 0.87 && x > midX + 0.024) {
      faceRegions[t] = 1; // Head of femur (medial proximal)
    } else if (yn > 0.84 && x <= midX + 0.024 && x > midX - 0.015) {
      faceRegions[t] = 2; // Neck of femur
    } else if (yn > 0.83 && x <= midX - 0.015) {
      faceRegions[t] = 3; // Greater trochanter (lateral proximal)
    } else if (yn >= 0.74 && yn <= 0.835 && x > midX - 0.012 && nz < 0.25) {
      faceRegions[t] = 4; // Lesser trochanter / Iliopsoas insertion
    } else if (yn >= 0.64 && yn <= 0.78 && nx < -0.25) {
      faceRegions[t] = 7; // Vastus lateralis origin (proximal lateral shaft)
    } else if (yn >= 0.26 && yn <= 0.74 && z < midZ - 0.005 && nz < -0.25) {
      faceRegions[t] = 5; // Linea aspera (posterior ridge)
    } else if (yn < 0.13 && x >= midX) {
      faceRegions[t] = 8; // Medial condyle of right femur
    } else if (yn < 0.13 && x < midX) {
      faceRegions[t] = 6; // Lateral condyle of right femur
    }
  }

  const rawDetails = [
    {
      id: 'femur-r-head',
      regionCode: 1,
      partId: 'FJ3365',
      ta2Id: 'TA2:1369',
      fmaId: 'FMA32853',
      nameVi: 'Chỏm xương đùi phải',
      nameEn: 'Head of right femur',
      nameLatin: 'Caput femoris',
      category: 'articular',
      placementStatus: 'surface_mapped',
      summaryVi: 'Khối cầu khớp với ổ cối xương chậu tạo khớp háng; bề mặt có hố chỏm xương đùi cho dây chằng tròn bám.',
      summaryEn: 'Hemispherical proximal articular head articulating with the acetabulum of the hip bone; features the fovea capitis for the ligament of head of femur.',
      relatedConceptIds: ['FMA16586'],
      clinicalPearlVi: 'Gãy cổ xương đùi có thể làm gián đoạn động mạch mũ đùi trong, gây hoại tử vô mạch chỏm xương đùi.',
      clinicalPearlEn: 'Intracapsular femoral neck fractures threaten the medial circumflex femoral retinacular vessels, risking avascular necrosis of the femoral head.',
      sourceRef: 'HMU2025 · TA2:1369',
    },
    {
      id: 'femur-r-neck',
      regionCode: 2,
      partId: 'FJ3365',
      ta2Id: 'TA2:1371',
      fmaId: 'FMA32855',
      nameVi: 'Cổ xương đùi phải',
      nameEn: 'Neck of right femur',
      nameLatin: 'Collum femoris',
      category: 'landmark',
      placementStatus: 'surface_mapped',
      summaryVi: 'Đoạn xương nối chỏm và thân xương đùi, hợp với trục thân góc cổ-thân khoảng 125–130°.',
      summaryEn: 'Oblique bony pillar connecting the femoral head to the shaft at a neck-shaft inclination angle of ~125–130°.',
      relatedConceptIds: ['FMA16586'],
      clinicalPearlVi: 'Là vị trí gãy xương điển hình ở người lớn tuổi bị loãng xương sau té ngã.',
      clinicalPearlEn: 'Common fracture site in osteoporotic elderly patients following low-energy lateral falls.',
      sourceRef: 'HMU2025 · TA2:1371',
    },
    {
      id: 'femur-r-greater-trochanter',
      regionCode: 3,
      partId: 'FJ3365',
      ta2Id: 'TA2:1372',
      fmaId: 'FMA32858',
      nameVi: 'Mấu chuyển lớn xương đùi phải',
      nameEn: 'Greater trochanter of right femur',
      nameLatin: 'Trochanter major',
      category: 'insertion',
      placementStatus: 'surface_mapped',
      summaryVi: 'Mỏm xương lớn phía ngoài đầu trên xương đùi, nơi bám tận của các cơ mông nhỡ, cơ mông bé và các cơ xoay ngoài khớp háng.',
      summaryEn: 'Prominent lateral proximal eminence serving as the insertion for gluteus medius, gluteus minimus, piriformis, and obturator muscles.',
      relatedConceptIds: ['FMA22328'],
      clinicalPearlVi: 'Là mốc sờ nắn lâm sàng quan trọng để đo chiều dài tương đối chi dưới (đường Nelaton-Roser).',
      clinicalPearlEn: 'Key palpable surface landmark used in assessing hip dislocation and limb-length discrepancy (Nélaton line).',
      sourceRef: 'HMU2025 · TA2:1372',
    },
    {
      id: 'femur-r-lesser-trochanter',
      regionCode: 4,
      partId: 'FJ3365',
      ta2Id: 'TA2:1374',
      fmaId: 'FMA32860',
      nameVi: 'Mấu chuyển bé (Bám tận cơ thắt lưng - chậu)',
      nameEn: 'Lesser trochanter (Iliopsoas insertion)',
      nameLatin: 'Trochanter minor',
      category: 'insertion',
      placementStatus: 'surface_mapped',
      summaryVi: 'Mỏm hình nón ở phía sau-trong nơi nối cổ và thân xương đùi, là điểm bám tận chung của cơ thắt lưng lớn và cơ chậu.',
      summaryEn: 'Posteromedial conical projection below the femoral neck serving as the combined insertion of the psoas major and iliacus muscles.',
      relatedConceptIds: ['FMA22342', 'FMA22322'],
      clinicalPearlVi: 'Gãy giật đơn độc mấu chuyển bé ở người lớn có thể là dấu hiệu bệnh lý ác tính di căn xương.',
      clinicalPearlEn: 'Isolated lesser trochanter avulsion in adults is strongly suspicious for underlying metastatic pathology.',
      sourceRef: 'HMU2025 · TA2:1374',
    },
    {
      id: 'femur-r-linea-aspera',
      regionCode: 5,
      partId: 'FJ3365',
      ta2Id: 'TA2:1382',
      fmaId: 'FMA32869',
      nameVi: 'Đường ráp xương đùi phải',
      nameEn: 'Linea aspera of right femur',
      nameLatin: 'Linea aspera',
      category: 'border',
      placementStatus: 'surface_mapped',
      summaryVi: 'Gờ xương dọc mặt sau thân xương đùi gồm mép trong và mép ngoài, là nơi bám của các cơ khép và vách gian cơ.',
      summaryEn: 'Longitudinal posterior crest of the femoral shaft with medial and lateral lips anchoring the adductor muscles and vasti.',
      relatedConceptIds: ['FMA38930'],
      sourceRef: 'HMU2025 · TA2:1382',
    },
    {
      id: 'femur-r-lateral-condyle',
      regionCode: 6,
      partId: 'FJ3365',
      ta2Id: 'TA2:1395',
      fmaId: 'FMA32878',
      nameVi: 'Lồi cầu ngoài xương đùi phải',
      nameEn: 'Lateral condyle of right femur',
      nameLatin: 'Condylus lateralis femoris',
      category: 'articular',
      placementStatus: 'surface_mapped',
      summaryVi: 'Khối khớp phía ngoài ở đầu dưới xương đùi tiếp khớp với mâm chày ngoài và sụn chêm ngoài trong khớp gối.',
      summaryEn: 'Lateral distal articular mass articulating with the lateral tibial plateau and lateral meniscus of the knee joint.',
      relatedConceptIds: ['FMA24477', 'FMA24486'],
      sourceRef: 'HMU2025 · TA2:1395',
    },
    {
      id: 'femur-r-vastus-origin',
      regionCode: 7,
      partId: 'FJ3365',
      ta2Id: 'TA2:1380',
      fmaId: 'FMA38930',
      nameVi: 'Vùng nguyên ủy cơ rộng ngoài',
      nameEn: 'Origin zone of vastus lateralis',
      nameLatin: 'Origo m. vasti lateralis',
      category: 'origin',
      placementStatus: 'surface_mapped',
      summaryVi: 'Bờ dưới mấu chuyển lớn và mép ngoài đường ráp nơi các thớ cơ rộng ngoài (cơ tứ đầu đùi) bắt đầu.',
      summaryEn: 'Anterolateral shaft below the greater trochanter and lateral lip of linea aspera giving origin to vastus lateralis.',
      relatedConceptIds: ['FMA38930'],
      sourceRef: 'HMU2025 · BodyParts3D',
    },
    {
      id: 'femur-r-medial-condyle',
      regionCode: 8,
      partId: 'FJ3365',
      ta2Id: 'TA2:1390',
      fmaId: 'FMA32875',
      nameVi: 'Lồi cầu trong xương đùi phải',
      nameEn: 'Medial condyle of right femur',
      nameLatin: 'Condylus medialis femoris',
      category: 'articular',
      placementStatus: 'surface_mapped',
      summaryVi: 'Khối khớp phía trong đầu dưới xương đùi, lớn hơn và xuống thấp hơn lồi cầu ngoài để bù trừ góc nghiêng sinh lý xương đùi.',
      summaryEn: 'Medial distal articular condyle, larger and projecting more distally to keep the knee joint plane horizontal.',
      relatedConceptIds: ['FMA24477', 'FMA24486'],
      sourceRef: 'HMU2025 · TA2:1390',
    },
  ];

  const details = attachPinsFromRegions(rawDetails, mesh, faceRegions, 0.24);
  return {
    data: {
      schemaVersion: 1,
      conceptId: 'FMA24474',
      partId: 'FJ3365',
      system: 'skeletal',
      inspectArchetype: 'surface_regions',
      coverageTier: 'surface_mapped',
      bilateralPairId: 'FMA24475',
      orientationGuide: {
        side: 'right',
        summaryVi: 'Xương đùi PHẢI (−X): chỏm hướng vào trong (+X về đường giữa) và hơi ra trước; đường ráp nằm ở mặt sau (−Z); đầu dưới có rãnh ròng rọc ở mặt trước.',
        summaryEn: 'RIGHT femur (−X): femoral head projects medially (+X toward midline) and slightly anteriorly; linea aspera runs posteriorly (−Z); patellar groove sits anteriorly.',
        landmarksVi: ['Chỏm hướng vào trong', 'Mấu chuyển lớn ở phía ngoài', 'Đường ráp ở mặt sau'],
        landmarksEn: ['Head points medially', 'Greater trochanter sits laterally', 'Linea aspera runs posteriorly'],
      },
      details,
      faceRegionRle: encodeFaceRegionsRle(faceRegions),
      triangleCount: mesh.triCount,
    },
    mesh,
  };
}

function buildRightBicepsShortHeadStarter() {
  const mesh = loadPartMesh('FJ1512');
  const faceRegions = new Uint16Array(mesh.triCount);
  const minY = mesh.part.bounds[0][1];
  const maxY = mesh.part.bounds[1][1];
  const height = maxY - minY;

  for (let t = 0; t < mesh.triCount; t++) {
    const {y} = triCentroidAndNormal(mesh.positions, mesh.indices, t);
    const yn = (y - minY) / height;
    if (yn >= 0.78) {
      faceRegions[t] = 1; // Origin
    } else if (yn <= 0.22) {
      faceRegions[t] = 3; // Insertion
    } else {
      faceRegions[t] = 2; // Muscle belly
    }
  }

  const rawDetails = [
    {
      id: 'biceps-r-short-origin',
      regionCode: 1,
      partId: 'FJ1512',
      ta2Id: 'TA2:2456',
      fmaId: 'FMA37684',
      nameVi: 'Nguyên ủy (Mỏm quạ xương vai phải)',
      nameEn: 'Origin (Coracoid process of right scapula)',
      nameLatin: 'Origo capitis brevis',
      category: 'origin',
      placementStatus: 'surface_mapped',
      summaryVi: 'Đầu ngắn cơ nhị đầu cánh tay phải xuất phát bằng gân dẹt tại đỉnh mỏm quạ xương vai, đi chung với cơ quạ - cánh tay.',
      summaryEn: 'Originates as a flat tendon from the apex of the coracoid process of the right scapula alongside coracobrachialis.',
      relatedConceptIds: ['FMA13395', 'FMA37665'],
      clinicalPearlVi: 'Chức năng hỗ trợ gấp và khép nhẹ khớp vai ngoài động tác gấp khuỷu.',
      clinicalPearlEn: 'Provides secondary flexion and weak adduction at the shoulder joint in addition to elbow flexion.',
      sourceRef: 'HMU2025 · TA2:2456',
    },
    {
      id: 'biceps-r-short-belly',
      regionCode: 2,
      partId: 'FJ1512',
      ta2Id: 'TA2:2456',
      fmaId: 'FMA37684',
      nameVi: 'Thân cơ đầu ngắn nhị đầu cánh tay phải',
      nameEn: 'Muscle belly (Short head of right biceps brachii)',
      nameLatin: 'Venter capitis brevis m. bicipitis brachii',
      category: 'layer_zone',
      placementStatus: 'surface_mapped',
      summaryVi: 'Phần thân cơ nằm phía trong thân cơ nhị đầu, hợp với đầu dài ở nửa dưới cánh tay.',
      summaryEn: 'Medial muscular belly of biceps brachii merging with the long head in the distal half of the arm.',
      relatedConceptIds: ['FMA23130'],
      sourceRef: 'HMU2025 · TA2:2456',
    },
    {
      id: 'biceps-r-short-insertion',
      regionCode: 3,
      partId: 'FJ1512',
      ta2Id: 'TA2:2454',
      fmaId: 'FMA37684',
      nameVi: 'Bám tận (Lồi củ quay xương quay phải)',
      nameEn: 'Insertion (Radial tuberosity & bicipital aponeurosis)',
      nameLatin: 'Insertio m. bicipitis brachii',
      category: 'insertion',
      placementStatus: 'surface_mapped',
      summaryVi: 'Gân tận bám vào mặt sau lồi củ xương quay và tỏa thành trẽ cân cơ nhị đầu hòa vào mạc cẳng tay.',
      summaryEn: 'Inserts into the posterior radial tuberosity and expands medially as the bicipital aponeurosis into deep antebrachial fascia.',
      relatedConceptIds: ['FMA23464'],
      clinicalPearlVi: 'Khi cánh tay ở tư thế sấp, cơ nhị đầu là cơ ngửa cẳng tay mạnh nhất; đồng thời là gân phản xạ C5–C6.',
      clinicalPearlEn: 'Most powerful supinator of the flexed forearm; tested clinically via the C5–C6 biceps tendon reflex.',
      sourceRef: 'HMU2025 · TA2:2454',
    },
  ];

  const details = attachPinsFromRegions(rawDetails, mesh, faceRegions, 0.22);
  return {
    schemaVersion: 1,
    conceptId: 'FMA37684',
    partId: 'FJ1512',
    system: 'muscular',
    inspectArchetype: 'muscle_attachment',
    coverageTier: 'surface_mapped',
    bilateralPairId: 'FMA37685',
    orientationGuide: {
      side: 'right',
      summaryVi: 'Đầu ngắn cơ nhị đầu cánh tay PHẢI nằm ở mặt trước cánh tay phải, phía trong đầu dài, đi từ mỏm quạ xương vai xuống lồi củ xương quay.',
      summaryEn: 'Short head of RIGHT biceps brachii lies in the anterior right arm medial to the long head, running from the coracoid process to the radial tuberosity.',
    },
    details,
    faceRegionRle: encodeFaceRegionsRle(faceRegions),
    triangleCount: mesh.triCount,
  };
}

function buildHeartStarter() {
  const makePin = partId => {
    const p = partById.get(partId);
    if (!p) return undefined;
    const cx = Number(((p.bounds[0][0] + p.bounds[1][0]) * 0.5).toFixed(5));
    const cy = Number(((p.bounds[0][1] + p.bounds[1][1]) * 0.5).toFixed(5));
    const cz = Number(((p.bounds[0][2] + p.bounds[1][2]) * 0.5).toFixed(5));
    return {pos: [cx, cy, cz], normal: [0, 0.15, 0.99]};
  };
  const lv = makePin('FJ2422');
  const rv = makePin('FJ2423');
  const la = makePin('FJ2438');
  const ra = makePin('FJ2439');
  const mv = makePin('FJ2420');
  const av = makePin('FJ2435');
  const pv = makePin('FJ2417');
  const tv = makePin('FJ2421');

  return {
    schemaVersion: 1,
    conceptId: 'FMA7088',
    system: 'cardiac',
    inspectArchetype: 'multi_part_organ',
    coverageTier: 'subpart_interactive',
    orientationGuide: {
      side: 'midline',
      summaryVi: 'Tim nằm lệch sang TRÁI trong trung thất giữa: mỏm tim hướng xuống dưới, ra trước và sang trái (+X); đáy tim hướng lên trên, ra sau và sang phải.',
      summaryEn: 'The heart sits obliquely in the middle mediastinum: apex points inferiorly, anteriorly, and left (+X); base faces posteriorly and right.',
    },
    details: [
      {
        id: 'part:FJ2422',
        regionCode: 1,
        partId: 'FJ2422',
        ta2Id: 'TA2:3996',
        fmaId: 'FMA9466',
        nameVi: 'Khoang tâm thất trái',
        nameEn: 'Cavity of left ventricle',
        nameLatin: 'Ventriculus sinister',
        category: 'chamber_valve',
        placementStatus: 'subpart_mesh',
        summaryVi: 'Buồng tim bơm máu giàu oxy qua van động mạch chủ vào tuần hoàn hệ thống; thành cơ dày gấp 2–3 lần thất phải.',
        summaryEn: 'Thick-walled systemic pumping chamber ejecting oxygenated blood across the aortic valve into the aorta.',
        ...(lv ? {pinLocalPos: lv.pos, pinNormal: lv.normal} : {}),
        relatedConceptIds: ['FMA3736', 'FMA3768'],
        clinicalPearlVi: 'Mỏm tâm thất trái tạo nên mỏm tim, thường sờ thấy ở khoang liên sườn V đường trung đòn trái.',
        clinicalPearlEn: 'Forms the cardiac apex, normally palpable at the left 5th intercostal space along the midclavicular line.',
        sourceRef: 'HMU2025 · TA2:3996',
      },
      {
        id: 'part:FJ2423',
        regionCode: 2,
        partId: 'FJ2423',
        ta2Id: 'TA2:3982',
        fmaId: 'FMA9291',
        nameVi: 'Khoang tâm thất phải',
        nameEn: 'Cavity of right ventricle',
        nameLatin: 'Ventriculus dexter',
        category: 'chamber_valve',
        placementStatus: 'subpart_mesh',
        summaryVi: 'Buồng tim nằm phía trước nhất, nhận máu tĩnh mạch qua van ba lá và bơm lên thân động mạch phổi.',
        summaryEn: 'Anterior crescent-shaped chamber receiving venous blood across the tricuspid valve and ejecting into the pulmonary trunk.',
        ...(rv ? {pinLocalPos: rv.pos, pinNormal: rv.normal} : {}),
        relatedConceptIds: ['FMA3768'],
        sourceRef: 'HMU2025 · TA2:3982',
      },
      {
        id: 'part:FJ2438',
        regionCode: 3,
        partId: 'FJ2438',
        ta2Id: 'TA2:3992',
        fmaId: 'FMA9531',
        nameVi: 'Thành tâm nhĩ trái',
        nameEn: 'Wall of left atrium',
        nameLatin: 'Atrium sinistrum',
        category: 'chamber_valve',
        placementStatus: 'subpart_mesh',
        summaryVi: 'Buồng tim nằm sau nhất (sát thực quản), nhận máu giàu oxy từ 4 tĩnh mạch phổi.',
        summaryEn: 'Posterior-most cardiac chamber receiving oxygenated blood from four pulmonary veins, directly anterior to the esophagus.',
        ...(la ? {pinLocalPos: la.pos, pinNormal: la.normal} : {}),
        relatedConceptIds: [],
        sourceRef: 'HMU2025 · TA2:3992',
      },
      {
        id: 'part:FJ2439',
        regionCode: 4,
        partId: 'FJ2439',
        ta2Id: 'TA2:3968',
        fmaId: 'FMA9457',
        nameVi: 'Thành tâm nhĩ phải',
        nameEn: 'Wall of right atrium',
        nameLatin: 'Atrium dextrum',
        category: 'chamber_valve',
        placementStatus: 'subpart_mesh',
        summaryVi: 'Nhận máu từ tĩnh mạch chủ trên, tĩnh mạch chủ dưới và xoang vành; chứa nút xoang nhĩ (SA node).',
        summaryEn: 'Receives systemic venous return from the SVC, IVC, and coronary sinus; houses the sinoatrial (SA) pacemaker node.',
        ...(ra ? {pinLocalPos: ra.pos, pinNormal: ra.normal} : {}),
        relatedConceptIds: [],
        sourceRef: 'HMU2025 · TA2:3968',
      },
      {
        id: 'part:FJ2420',
        regionCode: 5,
        partId: 'FJ2420',
        ta2Id: 'TA2:3999',
        fmaId: 'FMA7242',
        nameVi: 'Lá trước van hai lá',
        nameEn: 'Anterior leaflet of mitral valve',
        nameLatin: 'Cuspis anterior valvae mitralis',
        category: 'chamber_valve',
        placementStatus: 'subpart_mesh',
        summaryVi: 'Lá van nhĩ-thất trái ngăn dòng máu phụt ngược về tâm nhĩ trái trong thì tâm thu thất trái.',
        summaryEn: 'Anterior cusp of the left atrioventricular (bicuspid) valve preventing systolic regurgitation into the left atrium.',
        ...(mv ? {pinLocalPos: mv.pos, pinNormal: mv.normal} : {}),
        relatedConceptIds: [],
        sourceRef: 'HMU2025 · TA2:3999',
      },
      {
        id: 'part:FJ2435',
        regionCode: 6,
        partId: 'FJ2435',
        ta2Id: 'TA2:4009',
        fmaId: 'FMA7253',
        nameVi: 'Lá trước van động mạch chủ',
        nameEn: 'Anterior cusp of aortic valve',
        nameLatin: 'Valvula semilunaris dextra',
        category: 'chamber_valve',
        placementStatus: 'subpart_mesh',
        summaryVi: 'Một trong ba lá bán nguyệt của van động mạch chủ kiểm soát dòng máu ra từ tâm thất trái.',
        summaryEn: 'One of three semilunar cusps of the aortic valve guarding the left ventricular outflow tract.',
        ...(av ? {pinLocalPos: av.pos, pinNormal: av.normal} : {}),
        relatedConceptIds: ['FMA3736'],
        sourceRef: 'HMU2025 · TA2:4009',
      },
      {
        id: 'part:FJ2417',
        regionCode: 7,
        partId: 'FJ2417',
        ta2Id: 'TA2:3989',
        fmaId: 'FMA7247',
        nameVi: 'Lá trái van động mạch phổi',
        nameEn: 'Left anterior cusp of pulmonary valve',
        nameLatin: 'Valvula semilunaris sinistra trunci pulmonalis',
        category: 'chamber_valve',
        placementStatus: 'subpart_mesh',
        summaryVi: 'Lá van bán nguyệt tại lỗ thân động mạch phổi ngăn máu chảy ngược về thất phải thì tâm trương.',
        summaryEn: 'Semilunar cusp at the right ventricular outflow tract preventing diastolic pulmonary regurgitation.',
        ...(pv ? {pinLocalPos: pv.pos, pinNormal: pv.normal} : {}),
        relatedConceptIds: [],
        sourceRef: 'HMU2025 · TA2:3989',
      },
      {
        id: 'part:FJ2421',
        regionCode: 8,
        partId: 'FJ2421',
        ta2Id: 'TA2:3984',
        fmaId: 'FMA7238',
        nameVi: 'Lá trước van ba lá',
        nameEn: 'Anterior leaflet of tricuspid valve',
        nameLatin: 'Cuspis anterior valvae tricuspidalis',
        category: 'chamber_valve',
        placementStatus: 'subpart_mesh',
        summaryVi: 'Lá van lớn nhất của van nhĩ-thất phải, neo giữ bởi các thừng gân và cơ nhú thất phải.',
        summaryEn: 'Largest leaflet of the right atrioventricular valve anchored by chordae tendineae and papillary muscles.',
        ...(tv ? {pinLocalPos: tv.pos, pinNormal: tv.normal} : {}),
        relatedConceptIds: [],
        sourceRef: 'HMU2025 · TA2:3984',
      },
    ],
  };
}

function buildArchOfAortaStarter() {
  const mesh = loadPartMesh('FJ3411');
  const faceRegions = new Uint16Array(mesh.triCount);
  const bMin = mesh.part.bounds[0];
  const bMax = mesh.part.bounds[1];
  const midZ = (bMin[2] + bMax[2]) * 0.5;

  for (let t = 0; t < mesh.triCount; t++) {
    const {y, z} = triCentroidAndNormal(mesh.positions, mesh.indices, t);
    if (z > midZ + 0.012) {
      faceRegions[t] = 1; // Proximal arch / Brachiocephalic origin zone
    } else if (y > bMax[1] - 0.012 && z <= midZ + 0.012 && z >= midZ - 0.015) {
      faceRegions[t] = 2; // Crest / Left common carotid & subclavian origins
    } else if (z < midZ - 0.015) {
      faceRegions[t] = 3; // Distal aortic isthmus transition
    }
  }

  const rawDetails = [
    {
      id: 'aorta-arch-proximal',
      regionCode: 1,
      partId: 'FJ3411',
      ta2Id: 'TA2:4069',
      fmaId: 'FMA3768',
      nameVi: 'Đoạn gần cung động mạch chủ (gốc thân cánh tay đầu)',
      nameEn: 'Proximal aortic arch (Brachiocephalic origin)',
      nameLatin: 'Arcus aortae · pars proximalis',
      category: 'branch',
      placementStatus: 'surface_mapped',
      summaryVi: 'Phần nối tiếp động mạch chủ lên tại góc ức (T4), uốn cong ra sau và sang trái, tách ra thân động mạch cánh tay đầu.',
      summaryEn: 'Continuation of ascending aorta at the sternal angle (T4), arching posteriorly and left and giving rise to the brachiocephalic trunk.',
      relatedConceptIds: ['FMA3736', 'FMA3932'],
      sourceRef: 'HMU2025 tr.232 · TA2:4069',
    },
    {
      id: 'aorta-arch-crest',
      regionCode: 2,
      partId: 'FJ3411',
      ta2Id: 'TA2:4069',
      fmaId: 'FMA3768',
      nameVi: 'Đỉnh cung động mạch chủ (nhánh cảnh chung & dưới đòn trái)',
      nameEn: 'Superior arch crest (Left common carotid & subclavian origins)',
      nameLatin: 'Arcus aortae · vertex',
      category: 'branch',
      placementStatus: 'surface_mapped',
      summaryVi: 'Đỉnh cung tách ra động mạch cảnh chung trái và động mạch dưới đòn trái; thần kinh lang thang trái bắt chéo phía trước trái.',
      summaryEn: 'Superior convexity giving off the left common carotid and left subclavian arteries; crossed anteriorly by the left vagus nerve.',
      relatedConceptIds: ['FMA4058', 'FMA4694'],
      clinicalPearlVi: 'Dây thần kinh thanh quản quặt ngược trái vòng dưới cung động mạch chủ ngay cạnh dây chằng động mạch.',
      clinicalPearlEn: 'The left recurrent laryngeal nerve loops beneath the aortic arch adjacent to the ligamentum arteriosum.',
      sourceRef: 'HMU2025 tr.232 · TA2:4069',
    },
    {
      id: 'aorta-arch-isthmus',
      regionCode: 3,
      partId: 'FJ3411',
      ta2Id: 'TA2:4070',
      fmaId: 'FMA3768',
      nameVi: 'Eo động mạch chủ (chuyển tiếp động mạch chủ xuống)',
      nameEn: 'Aortic isthmus (Descending transition)',
      nameLatin: 'Isthmus aortae',
      category: 'landmark',
      placementStatus: 'surface_mapped',
      summaryVi: 'Đoạn hẹp sinh lý ngay sau nguyên ủy động mạch dưới đòn trái, liên tiếp động mạch chủ ngực ngang bờ dưới T4.',
      summaryEn: 'Physiological narrowing just distal to the left subclavian artery origin, continuing into the descending thoracic aorta at T4.',
      relatedConceptIds: ['FMA4694'],
      clinicalPearlVi: 'Eo động mạch chủ là vị trí hay gặp nhất của chấn thương đứt động mạch chủ do giảm tốc đột ngột và hẹp eo động mạch chủ bẩm sinh.',
      clinicalPearlEn: 'Classic site of coarctation of the aorta and traumatic aortic transection during rapid deceleration.',
      sourceRef: 'HMU2025 tr.232 · TA2:4070',
    },
  ];

  const details = attachPinsFromRegions(rawDetails, mesh, faceRegions, 0.18);
  return {
    schemaVersion: 1,
    conceptId: 'FMA3768',
    partId: 'FJ3411',
    system: 'arterial',
    inspectArchetype: 'vascular_neural_tree',
    coverageTier: 'surface_mapped',
    orientationGuide: {
      side: 'midline',
      summaryVi: 'Cung động mạch chủ uốn cong từ trước-phải ra sau-trái (+X) vắt ngang qua phế quản chính trái và chia 3 nhánh lớn từ đỉnh cung.',
      summaryEn: 'The aortic arch curves from anterior-right to posterior-left (+X) over the left main bronchus, giving off three major superior branches.',
    },
    details,
    faceRegionRle: encodeFaceRegionsRle(faceRegions),
    triangleCount: mesh.triCount,
  };
}

function main() {
  mkdirSync(DATA_DIR, {recursive: true});
  mkdirSync(PUBLIC_DIR, {recursive: true});

  const regenerateStarters = process.argv.includes('--regenerate-starters');
  const writeStarter = (conceptId, buildFn) => {
    const targetPath = join(DATA_DIR, `${conceptId}.json`);
    if (existsSync(targetPath) && !regenerateStarters) return;
    const payload = buildFn();
    writeFileSync(targetPath, `${JSON.stringify(payload, null, 2)}\n`);
  };

  // Build starter curated files
  const rightFemur = buildRightFemurStarter();
  writeStarter('FMA24474', () => rightFemur.data);

  const leftFemurMesh = loadPartMesh('FJ3259');
  writeStarter('FMA24475', () =>
    mirrorConceptData(rightFemur.data, 'FMA24475', {
      targetPartId: 'FJ3259',
      sourceGeometry: {
        positions: rightFemur.mesh.positions,
        indices: rightFemur.mesh.indices,
      },
      targetGeometry: {
        positions: leftFemurMesh.positions,
        indices: leftFemurMesh.indices,
      },
    }),
  );

  const rightBiceps = buildRightBicepsShortHeadStarter();
  writeStarter('FMA37684', () => rightBiceps);

  const rightBicepsMesh = loadPartMesh('FJ1512');
  const leftBicepsMesh = loadPartMesh('FJ1512M');
  writeStarter('FMA37685', () =>
    mirrorConceptData(rightBiceps, 'FMA37685', {
      targetPartId: 'FJ1512M',
      sourceGeometry: {
        positions: rightBicepsMesh.positions,
        indices: rightBicepsMesh.indices,
      },
      targetGeometry: {
        positions: leftBicepsMesh.positions,
        indices: leftBicepsMesh.indices,
      },
    }),
  );

  writeStarter('FMA7088', buildHeartStarter);
  writeStarter('FMA3768', buildArchOfAortaStarter);

  // Collect all curated JSON concept IDs in data/pro-inspect/
  const IGNORED_FILES = new Set(['index.json', 'curated-muscle-tables.json']);
  const curatedFiles = readdirSync(DATA_DIR).filter(
    name => name.endsWith('.json') && !IGNORED_FILES.has(name),
  );
  const detailedConceptIds = new Set();
  const detailMetaMap = new Map();

  for (const file of curatedFiles) {
    const conceptId = file.replace(/\.json$/i, '');
    detailedConceptIds.add(conceptId);
    try {
      const payload = JSON.parse(readFileSync(join(DATA_DIR, file), 'utf8'));
      const details = Array.isArray(payload.details) ? payload.details : [];
      const placedDetailCount = details.filter(d => {
        if (d.placementStatus === 'unplaced') return false;
        return Boolean(d.pinLocalPos || (d.partId && d.placementStatus === 'subpart_mesh'));
      }).length;
      const hasFacePaint = Boolean(
        payload.faceRegionRle?.length ||
          (payload.partFaceRegionRle && Object.keys(payload.partFaceRegionRle).length > 0),
      );
      const coverageTier =
        payload.coverageTier ??
        (hasFacePaint
          ? 'surface_mapped'
          : placedDetailCount > 0 && details.some(d => Boolean(d.partId))
            ? 'subpart_interactive'
            : 'textbook_structured');
      const hasStructuredFacts = Boolean(
        payload.structuredFacts && Object.keys(payload.structuredFacts).length > 0,
      );
      const relatedSet = new Set(Array.isArray(payload.relatedConceptIds) ? payload.relatedConceptIds : []);
      for (const d of details) {
        for (const r of d.relatedConceptIds ?? []) relatedSet.add(r);
      }
      detailMetaMap.set(conceptId, {
        ...(payload.system ? {system: payload.system} : {}),
        ...(payload.inspectArchetype ? {inspectArchetype: payload.inspectArchetype} : {}),
        coverageTier,
        detailCount: details.length,
        placedDetailCount,
        hasStructuredFacts,
        ...(relatedSet.size > 0 ? {relatedConceptIds: [...relatedSet]} : {}),
      });
    } catch {
      // Ignore malformed file metadata; schema test will catch it.
    }
  }

  const glbMap = new Map();
  const highLodDir = resolve(ROOT, 'public/models/high-lod');
  if (existsSync(highLodDir)) {
    for (const file of readdirSync(highLodDir)) {
      if (!file.toLowerCase().endsWith('.glb')) continue;
      const conceptId = file.replace(/\.glb$/i, '');
      glbMap.set(conceptId, `/models/high-lod/${file}`);
    }
  }

  const index = buildProInspectIndex(atlas, detailedConceptIds, glbMap, detailMetaMap);
  writeFileSync(join(DATA_DIR, 'index.json'), `${JSON.stringify(index)}\n`);

  // Sync data/pro-inspect/*.json -> public/pro-inspect/*.json (excluding internal curated tables)
  for (const file of readdirSync(DATA_DIR)) {
    if (!file.endsWith('.json') || file === 'curated-muscle-tables.json') continue;
    copyFileSync(join(DATA_DIR, file), join(PUBLIC_DIR, file));
  }

  console.log('Generated pro-inspect index:', {
    totalConcepts: index.totalConcepts,
    totalParts: index.totalParts,
    byArchetype: index.summary.byArchetype,
    bySystem: index.summary.bySystem,
    byCoverageTier: index.summary.byCoverageTier,
    structuredFactsCount: index.summary.structuredFactsCount,
    tierBAutoCount: index.summary.tierBAutoCount,
    bilateralPairCount: index.summary.bilateralPairCount,
    detailedJsonCount: index.summary.detailedJsonCount,
  });
}

main();
