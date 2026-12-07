import { describe, expect, it } from 'vitest';
import { unsurForSurvey } from './survey-constants';

const list = [
  { id: 'a', code: 'A', survey_id: null },
  { id: '1', code: '1', survey_id: null },
  { id: 'x', code: null, survey_id: 'lain' },
];

describe('unsurForSurvey', () => {
  it('menawarkan unsur umum plus unsur khusus survei itu saja', () => {
    expect(unsurForSurvey(list, 's1').map((u) => u.id)).toEqual(['a', '1']);
    expect(unsurForSurvey(list, 'lain').map((u) => u.id)).toEqual(['a', '1', 'x']);
    expect(unsurForSurvey(list, '')).toHaveLength(3);
  });
});
