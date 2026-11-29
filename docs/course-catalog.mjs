import {COURSES} from './flight.mjs';
import {courseHeading, guideFor} from './course-text.mjs';
import {loadCourseModel} from './course-guide.mjs';

export const swissChoice = Object.freeze({...courseHeading('muerrenfluh'),survey:true});
export const gorgeChoice = Object.freeze({...courseHeading('viamala'),survey:true});
export const rhineChoice = Object.freeze({...courseHeading('ruinaulta'),survey:true});
export const cailleChoice = Object.freeze({...courseHeading('caille'),survey:true});
export const lakeChoice = Object.freeze({...courseHeading('oeschinensee'),survey:true});
export const coastChoice = Object.freeze({...courseHeading('etretat'),survey:true});
export const bigBendChoice = Object.freeze({...courseHeading("big-bend"),survey:true});
export const courseChoices = [...COURSES, swissChoice, gorgeChoice, rhineChoice, cailleChoice, lakeChoice, coastChoice, bigBendChoice];

export function surveyInfoFor(id) {
  const guide=guideFor(id);
  return guide?.credit ? guide : undefined;
}

// Each surveyed landscape loads only when the player chooses its course.
export async function loadCourse(choice) {
  if (choice.id === swissChoice.id) {
    const [course, scenery] = await Promise.all([
      loadCourseModel(choice.id), import('./swiss-world.mjs'),
    ]);
    await scenery.prepareSwissScenery();
    return {course, createScenery:scenery.createSwissScenery};
  }
  if (choice.id === gorgeChoice.id) {
    const [course, scenery] = await Promise.all([
      loadCourseModel(choice.id), import('./viamala-world.mjs'),
    ]);
    await scenery.prepareViamalaScenery();
    return {course, createScenery:scenery.createViamalaScenery};
  }
  if (choice.id === rhineChoice.id) {
    const [course, scenery] = await Promise.all([
      loadCourseModel(choice.id), import('./ruinaulta-world.mjs'),
    ]);
    await scenery.prepareRuinaultaScenery();
    return {course, createScenery:scenery.createRuinaultaScenery};
  }
  if (choice.id === cailleChoice.id) {
    const [course, scenery] = await Promise.all([loadCourseModel(choice.id), import('./caille-world.mjs')]);
    await scenery.prepareCailleScenery();
    return {course, createScenery:scenery.createCailleScenery};
  }
  if (choice.id === lakeChoice.id) {
    const [course, scenery] = await Promise.all([loadCourseModel(choice.id), import('./oeschinensee-world.mjs')]);
    await scenery.prepareOeschinenseeScenery();
    return {course, createScenery:scenery.createOeschinenseeScenery};
  }
  if (choice.id === coastChoice.id) {
    const [course, scenery] = await Promise.all([loadCourseModel(choice.id), import('./etretat-world.mjs')]);
    await scenery.prepareEtretatScenery();
    return {course, createScenery:scenery.createEtretatScenery};
  }
  if (choice.id === bigBendChoice.id) {
    const [course, scenery] = await Promise.all([loadCourseModel(choice.id), import('./big-bend-world.mjs')]);
    await scenery.prepareBigBendScenery();
    return {course, createScenery:scenery.createBigBendScenery};
  }
  return {course:choice};
}
