import type { Course } from './practiceEngine';
import { getStudyMaterials } from './studyMaterials';

const sources = import.meta.glob<Course>('../data/practice/*.json', { eager: true, import: 'default' });
const materials = getStudyMaterials();
export const practiceCatalog = Object.values(sources).map((course) => {
  const original = materials.find((item) => item.id === course.materialId);
  if (course.materialId && !original) throw Error('Missing study material for ' + course.slug);
  return { course, href: '/resources/practice/' + course.slug + '/', original };
});
