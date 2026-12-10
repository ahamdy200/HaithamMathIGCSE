export type DiagnosticTrackId =
  | 'checkpoint-0096'
  | 'stage-7'
  | 'stage-8'
  | 'igcse-core-0580'
  | 'edexcel-higher-4ma1';

export type DiagnosticTopic = 'Number' | 'Algebra' | 'Geometry & Measure' | 'Data & Probability';

export type VirtualToolKind = 'ruler' | 'protractor';

export interface DiagnosticQuestion {
  id: string;
  numberLabel: string;
  topic: DiagnosticTopic;
  prompt: string;
  unit?: string;
  placeholder?: string;
  /** Multiple choice options when visual/categorical selection is clearer */
  options?: string[];
  /** Optional interactive virtual measurement canvas */
  virtualTool?: {
    kind: VirtualToolKind;
    /** For ruler: line length in SVG cm units (1 cm = 32 px). For protractor: reflex/acute angle in degrees */
    targetValue: number;
    caption: string;
  };
  /** Accepted final answers (stripped before sending to student!) */
  acceptedAnswers: string[];
  /** Numeric tolerance check for decimals/measurements */
  numericTarget?: {
    min: number;
    max: number;
  };
  marks: number;
}

export interface DiagnosticTrack {
  id: DiagnosticTrackId;
  title: string;
  shortLabel: string;
  paperSource: string;
  targetGroup: string;
  calculatorAllowed: boolean;
  recommendedNextLevel: string;
  reinforceLevel: string;
  questions: DiagnosticQuestion[];
}

export const DIAGNOSTIC_TRACKS: Record<DiagnosticTrackId, DiagnosticTrack> = {
  'checkpoint-0096': {
    id: 'checkpoint-0096',
    title: 'Year 6 → Year 7 Readiness Diagnostic',
    shortLabel: 'Primary Checkpoint (0096)',
    paperSource: 'Cambridge Primary Checkpoint 0096/01 · April 2023',
    targetGroup: 'Entering Year 7',
    calculatorAllowed: false,
    recommendedNextLevel: 'Ready for Year 7 (Stage 7)',
    reinforceLevel: 'Year 6 Foundations Reinforcement Needed',
    questions: [
      {
        id: 'cp-1a',
        numberLabel: '1(a)',
        topic: 'Number',
        prompt: 'Calculate: 75 × 5 × 2 + 65',
        acceptedAnswers: ['815'],
        marks: 1,
      },
      {
        id: 'cp-1b',
        numberLabel: '1(b)',
        topic: 'Number',
        prompt: 'Calculate: 8 + (3 + 2) × 7',
        acceptedAnswers: ['43'],
        marks: 1,
      },
      {
        id: 'cp-2',
        numberLabel: '2',
        topic: 'Geometry & Measure',
        prompt: 'A quarter-circle sector has radius 5 cm. Write the length of the diameter of the full circle.',
        unit: 'cm',
        acceptedAnswers: ['10', '10cm'],
        marks: 1,
      },
      {
        id: 'cp-3',
        numberLabel: '3',
        topic: 'Geometry & Measure',
        prompt: 'Write 2.5 hours in minutes.',
        unit: 'minutes',
        acceptedAnswers: ['150', '150minutes', '150mins'],
        marks: 1,
      },
      {
        id: 'cp-4',
        numberLabel: '4',
        topic: 'Number',
        prompt: 'Calculate: 1/2 ÷ 3 (give your answer as a fraction)',
        acceptedAnswers: ['1/6'],
        numericTarget: { min: 0.166, max: 0.17 },
        marks: 1,
      },
      {
        id: 'cp-5',
        numberLabel: '5',
        topic: 'Geometry & Measure',
        prompt: 'Use the Virtual Protractor tool to measure the marked reflex angle.',
        unit: '°',
        virtualTool: {
          kind: 'protractor',
          targetValue: 240,
          caption: 'Drag & rotate the virtual protractor to measure the marked reflex angle.',
        },
        acceptedAnswers: ['240'],
        numericTarget: { min: 237, max: 243 },
        marks: 1,
      },
      {
        id: 'cp-6a',
        numberLabel: '6(a)',
        topic: 'Number',
        prompt: 'From the list: 1, 3, 7, 11, 13, 17, 21, 23, 27 — write the common multiple of 3 and 7.',
        acceptedAnswers: ['21'],
        marks: 1,
      },
      {
        id: 'cp-6b',
        numberLabel: '6(b)',
        topic: 'Number',
        prompt: 'From the list: 2, 4, 6, 22, 24, 26, 32, 34, 36 — write the common factor of 4 and 6.',
        acceptedAnswers: ['2'],
        marks: 1,
      },
      {
        id: 'cp-8',
        numberLabel: '8',
        topic: 'Number',
        prompt: 'Add the two negative numbers: −25 + (−10)',
        acceptedAnswers: ['-35'],
        marks: 1,
      },
      {
        id: 'cp-9a',
        numberLabel: '9(a)',
        topic: 'Number',
        prompt: 'Calculate: 2/3 of 18',
        acceptedAnswers: ['12', '12/1'],
        marks: 1,
      },
      {
        id: 'cp-10a',
        numberLabel: '10(a)',
        topic: 'Number',
        prompt: 'Calculate: 141.56 + 13.213',
        acceptedAnswers: ['154.773'],
        marks: 1,
      },
      {
        id: 'cp-10b',
        numberLabel: '10(b)',
        topic: 'Number',
        prompt: 'Find the missing number: 17.512 − [ ? ] = 4.3',
        acceptedAnswers: ['13.212'],
        marks: 1,
      },
      {
        id: 'cp-17',
        numberLabel: '17',
        topic: 'Algebra',
        prompt: 'Safia starts at 52 and counts backwards in sevens. Mia starts at −10 and counts forwards in nines. Write the number they both say.',
        acceptedAnswers: ['17'],
        marks: 1,
      },
      {
        id: 'cp-19',
        numberLabel: '19',
        topic: 'Number',
        prompt: 'Calculate: 32.723 + 60/1000',
        acceptedAnswers: ['32.783'],
        marks: 1,
      },
      {
        id: 'cp-23',
        numberLabel: '23',
        topic: 'Algebra',
        prompt: 'In a linear sequence made by subtracting a constant amount, the 2nd term is 1.6 and the 6th term is 0.4. Write the 8th term.',
        acceptedAnswers: ['-0.2', '-1/5'],
        marks: 2,
      },
    ],
  },

  'stage-7': {
    id: 'stage-7',
    title: 'Year 7 → Year 8 Readiness Diagnostic',
    shortLabel: 'Stage 7 End-of-Year',
    paperSource: 'Cambridge Lower Secondary Mathematics · Stage 7',
    targetGroup: 'Entering Year 8',
    calculatorAllowed: true,
    recommendedNextLevel: 'Ready for Year 8 (Stage 8)',
    reinforceLevel: 'Year 7 Core Reinforcement Needed',
    questions: [
      {
        id: 's7-2',
        numberLabel: '2',
        topic: 'Number',
        prompt: 'Find the lowest common multiple (LCM) of 8 and 12.',
        acceptedAnswers: ['24'],
        marks: 1,
      },
      {
        id: 's7-4a',
        numberLabel: '4(a)',
        topic: 'Number',
        prompt: 'Work out: 6.7 × 10⁵',
        acceptedAnswers: ['670000', '670,000'],
        marks: 1,
      },
      {
        id: 's7-4d',
        numberLabel: '4(d)',
        topic: 'Number',
        prompt: 'Work out: 3.503 ÷ 2',
        acceptedAnswers: ['1.7515'],
        marks: 1,
      },
      {
        id: 's7-5',
        numberLabel: '5',
        topic: 'Algebra',
        prompt: 'Work out the value of w/3 − v when w = 33 and v = 7.',
        acceptedAnswers: ['4'],
        marks: 1,
      },
      {
        id: 's7-6',
        numberLabel: '6',
        topic: 'Algebra',
        prompt: 'Expand and simplify: 4(x − 3) + 5',
        acceptedAnswers: ['4x-7', '-7+4x'],
        marks: 2,
      },
      {
        id: 's7-7',
        numberLabel: '7',
        topic: 'Geometry & Measure',
        prompt: 'Angles around a point are 60°, 175°, and x°. Vertically opposite to another angle 152° is y°. Work out x + y.',
        unit: '°',
        acceptedAnswers: ['277'],
        marks: 2,
      },
      {
        id: 's7-9a',
        numberLabel: '9(a)',
        topic: 'Number',
        prompt: 'Work out 1 3/4 + 7 2/3 in simplest form (e.g. 9 5/12 or improper fraction).',
        acceptedAnswers: ['9 5/12', '113/12'],
        numericTarget: { min: 9.41, max: 9.42 },
        marks: 1,
      },
      {
        id: 's7-9b',
        numberLabel: '9(b)',
        topic: 'Number',
        prompt: 'Work out: 7/8 ÷ 3/4 (give answer as a mixed number or fraction).',
        acceptedAnswers: ['1 1/6', '7/6'],
        numericTarget: { min: 1.16, max: 1.17 },
        marks: 2,
      },
      {
        id: 's7-10b',
        numberLabel: '10(b)',
        topic: 'Algebra',
        prompt: 'Write a formula for the number of days (d) in w weeks.',
        placeholder: 'e.g. d = ...',
        acceptedAnswers: ['d=7w', 'd=7*w', 'd=w*7'],
        marks: 1,
      },
      {
        id: 's7-14',
        numberLabel: '14',
        topic: 'Algebra',
        prompt: 'First term is 3. Term-to-term rule is: multiply by 2 then add 4. Write the 3rd term.',
        acceptedAnswers: ['24'],
        marks: 2,
      },
      {
        id: 's7-17',
        numberLabel: '17',
        topic: 'Geometry & Measure',
        prompt: 'Convert 8 cm² into mm².',
        unit: 'mm²',
        acceptedAnswers: ['800'],
        marks: 1,
      },
      {
        id: 's7-19',
        numberLabel: '19',
        topic: 'Number',
        prompt: 'Share $63 between Art and Bea in the ratio 4 : 5. How much does Bea receive?',
        unit: '$',
        acceptedAnswers: ['35', '$35'],
        marks: 2,
      },
      {
        id: 's7-20a',
        numberLabel: '20(a)',
        topic: 'Data & Probability',
        prompt: 'Eight cards: 1, 2, 3, 7, 9, 12, 17, 21. Find the probability of picking an odd number (simplest fraction).',
        acceptedAnswers: ['3/4', '0.75'],
        marks: 1,
      },
      {
        id: 's7-21',
        numberLabel: '21',
        topic: 'Geometry & Measure',
        prompt: 'A map has a scale of 1 : 25 000. Two villages are 14 cm apart on the map. What is the real distance in km?',
        unit: 'km',
        acceptedAnswers: ['3.5', '3.5km'],
        marks: 2,
      },
      {
        id: 's7-23',
        numberLabel: '23',
        topic: 'Geometry & Measure',
        prompt: 'A cube of side 6 cm has the same volume as a cuboid of length 12 cm and width 2 cm. Find the height of the cuboid.',
        unit: 'cm',
        acceptedAnswers: ['9', '9cm'],
        marks: 2,
      },
    ],
  },

  'stage-8': {
    id: 'stage-8',
    title: 'Year 8 → Year 9 Readiness Diagnostic',
    shortLabel: 'Stage 8 End-of-Year',
    paperSource: 'Cambridge Lower Secondary Mathematics · Stage 8',
    targetGroup: 'Entering Year 9 / Pre-IGCSE',
    calculatorAllowed: true,
    recommendedNextLevel: 'Ready for Year 9 / Pre-IGCSE',
    reinforceLevel: 'Year 8 Core Reinforcement Needed',
    questions: [
      {
        id: 's8-1a',
        numberLabel: '1(a)',
        topic: 'Number',
        prompt: 'Fill in the missing number: 35 ÷ [ ? ] = −7',
        acceptedAnswers: ['-5'],
        marks: 1,
      },
      {
        id: 's8-1c',
        numberLabel: '1(c)',
        topic: 'Number',
        prompt: 'Simplify 8¹² ÷ 8³ = 8^[ ? ]. Write the missing power.',
        acceptedAnswers: ['9', '8^9'],
        marks: 1,
      },
      {
        id: 's8-2',
        numberLabel: '2',
        topic: 'Number',
        prompt: 'Write 540 as a product of its prime factors in index form (e.g. 2^2 * 3^3 * 5).',
        acceptedAnswers: ['2^2*3^3*5', '2^2x3^3x5', '2²×3³×5', '2^2×3^3×5', '5*3^3*2^2'],
        marks: 2,
      },
      {
        id: 's8-3',
        numberLabel: '3',
        topic: 'Algebra',
        prompt: 'Which equations are parallel to y = 4x + 2?',
        options: [
          'y = 2x + 4 and y = 4x − 7',
          'y = 4x − 7 and y = 4x + 1¼',
          'y = 4x + 1¼ and y = 10 − 4x',
          'y = 2x + 4 only',
        ],
        acceptedAnswers: ['y = 4x − 7 and y = 4x + 1¼'],
        marks: 1,
      },
      {
        id: 's8-4b',
        numberLabel: '4(b)',
        topic: 'Number',
        prompt: 'Work out: 6.8 × 9.9',
        acceptedAnswers: ['67.32'],
        marks: 2,
      },
      {
        id: 's8-5b',
        numberLabel: '5(b)',
        topic: 'Geometry & Measure',
        prompt: 'The bearing of K from J is 215°. Work out the bearing of J from K (3-figure bearing).',
        unit: '°',
        acceptedAnswers: ['035', '35', '035°', '35°'],
        marks: 2,
      },
      {
        id: 's8-7',
        numberLabel: '7',
        topic: 'Geometry & Measure',
        prompt: 'The angles in a triangle are in the ratio 2 : 3 : 7. Find the size of the largest angle.',
        unit: '°',
        acceptedAnswers: ['105', '105°'],
        marks: 2,
      },
      {
        id: 's8-8b',
        numberLabel: '8(b)',
        topic: 'Geometry & Measure',
        prompt: 'Point A is (−3, 2) and M is (1, 1). M is the midpoint of AB. Find the coordinates of B as (x, y).',
        placeholder: '(x, y)',
        acceptedAnswers: ['(5,0)', '5,0'],
        marks: 2,
      },
      {
        id: 's8-9b',
        numberLabel: '9(b)',
        topic: 'Algebra',
        prompt: 'Expand: 3x(x + 2)',
        acceptedAnswers: ['3x^2+6x', '3x²+6x', '6x+3x^2'],
        marks: 1,
      },
      {
        id: 's8-11',
        numberLabel: '11',
        topic: 'Data & Probability',
        prompt: 'The probability of a spinner landing on red is 2/5. What is the probability of NOT landing on red?',
        acceptedAnswers: ['3/5', '0.6', '60%'],
        marks: 1,
      },
      {
        id: 's8-14',
        numberLabel: '14',
        topic: 'Number',
        prompt: 'Which of these fractions equal recurring decimals: 5/6, 4/5, 3/8, 7/15, 4/9, 3/20?',
        options: [
          '5/6, 7/15, and 4/9',
          '4/5, 3/8, and 3/20',
          '5/6 and 4/9 only',
          '7/15 and 3/8 only',
        ],
        acceptedAnswers: ['5/6, 7/15, and 4/9'],
        marks: 1,
      },
      {
        id: 's8-15b',
        numberLabel: '15(b)',
        topic: 'Algebra',
        prompt: 'Find the nth term rule for the sequence: 5, 8, 11, 14, ...',
        placeholder: 'e.g. 3n + ...',
        acceptedAnswers: ['3n+2', '2+3n'],
        marks: 1,
      },
      {
        id: 's8-17b',
        numberLabel: '17(b)',
        topic: 'Data & Probability',
        prompt: 'Two fair dice are rolled and their scores added. Find the probability of getting a total of 5 (simplest fraction).',
        acceptedAnswers: ['1/9', '4/36'],
        numericTarget: { min: 0.11, max: 0.112 },
        marks: 2,
      },
      {
        id: 's8-18',
        numberLabel: '18',
        topic: 'Number',
        prompt: 'Decrease $160 by 15%. Give the final amount.',
        unit: '$',
        acceptedAnswers: ['136', '$136'],
        marks: 1,
      },
      {
        id: 's8-19',
        numberLabel: '19',
        topic: 'Algebra',
        prompt: 'Solve the equation: (2/3)x + 9 = 23',
        acceptedAnswers: ['21', 'x=21'],
        marks: 2,
      },
    ],
  },

  'igcse-core-0580': {
    id: 'igcse-core-0580',
    title: 'OL Core / Pre-IGCSE Placement Diagnostic',
    shortLabel: 'Cambridge 0580/13 Core',
    paperSource: 'Cambridge IGCSE Mathematics 0580/13 · Oct/Nov 2018',
    targetGroup: 'OL Core vs Extended Decision',
    calculatorAllowed: true,
    recommendedNextLevel: 'Ready for OL Extended / Higher Track',
    reinforceLevel: 'OL Core / Pre-IGCSE Foundation Track',
    questions: [
      {
        id: 'c0580-1',
        numberLabel: '1',
        topic: 'Geometry & Measure',
        prompt: 'Use the Virtual Ruler tool to measure the length of the line in centimetres.',
        unit: 'cm',
        virtualTool: {
          kind: 'ruler',
          targetValue: 7.4,
          caption: 'Drag & rotate the virtual ruler to align 0 cm with the start of the line.',
        },
        acceptedAnswers: ['7.4'],
        numericTarget: { min: 7.2, max: 7.6 },
        marks: 1,
      },
      {
        id: 'c0580-2',
        numberLabel: '2',
        topic: 'Number',
        prompt: 'Work out 7/11 of 198 kg.',
        unit: 'kg',
        acceptedAnswers: ['126'],
        marks: 1,
      },
      {
        id: 'c0580-3',
        numberLabel: '3',
        topic: 'Number',
        prompt: 'Work out $1.45 as a percentage of $72.50.',
        unit: '%',
        acceptedAnswers: ['2', '2%'],
        marks: 1,
      },
      {
        id: 'c0580-4',
        numberLabel: '4',
        topic: 'Number',
        prompt: 'Calculate: (5.39 − 0.98) / (0.743 − 0.0743) (give to 3 s.f.)',
        acceptedAnswers: ['6.59', '6.595'],
        numericTarget: { min: 6.59, max: 6.596 },
        marks: 1,
      },
      {
        id: 'c0580-5',
        numberLabel: '5',
        topic: 'Algebra',
        prompt: 'Factorise: y − 2y²',
        acceptedAnswers: ['y(1-2y)'],
        marks: 1,
      },
      {
        id: 'c0580-8',
        numberLabel: '8',
        topic: 'Number',
        prompt: 'Share $72 in the ratio 5 : 4. Write the two amounts as a : b (e.g. 40 : 32).',
        acceptedAnswers: ['40:32', '40,32'],
        marks: 2,
      },
      {
        id: 'c0580-10',
        numberLabel: '10',
        topic: 'Algebra',
        prompt: 'Simplify: 2p − q − 3q − 5p',
        acceptedAnswers: ['-3p-4q', '-4q-3p'],
        marks: 2,
      },
      {
        id: 'c0580-12',
        numberLabel: '12',
        topic: 'Number',
        prompt: 'Without a calculator, work out 1/4 ÷ 2/3 (as a fraction).',
        acceptedAnswers: ['3/8', '0.375'],
        marks: 2,
      },
      {
        id: 'c0580-13b',
        numberLabel: '13(b)',
        topic: 'Number',
        prompt: 'Write 0.00813 in standard form (e.g. 8.13 × 10^-3).',
        acceptedAnswers: ['8.13*10^-3', '8.13x10^-3', '8.13×10^-3', '8.13×10⁻³', '8.13e-3'],
        marks: 1,
      },
      {
        id: 'c0580-15',
        numberLabel: '15',
        topic: 'Data & Probability',
        prompt: 'Probabilities of picking toys are Car: 0.2, Train: 0.45, Other: 0.08. Find the probability of Bus.',
        acceptedAnswers: ['0.27'],
        marks: 2,
      },
      {
        id: 'c0580-18a',
        numberLabel: '18(a)',
        topic: 'Data & Probability',
        prompt: 'Find the median of: 16, 7, 23, 18, 73, 20, 95, 17, 89, 54',
        acceptedAnswers: ['21.5'],
        marks: 2,
      },
      {
        id: 'c0580-20',
        numberLabel: '20',
        topic: 'Geometry & Measure',
        prompt: 'Work out the size of an interior angle of a regular 20-sided polygon.',
        unit: '°',
        acceptedAnswers: ['162', '162°'],
        marks: 2,
      },
      {
        id: 'c0580-22',
        numberLabel: '22',
        topic: 'Geometry & Measure',
        prompt: 'Triangle ABC is similar to PQR. BC = 8 cm, QR = 20 cm, PR = 23 cm, AC = x cm. Find x.',
        unit: 'cm',
        acceptedAnswers: ['9.2'],
        marks: 2,
      },
      {
        id: 'c0580-24',
        numberLabel: '24',
        topic: 'Geometry & Measure',
        prompt: 'A car travels at 108 km/h for 20 seconds. Calculate the distance in metres.',
        unit: 'm',
        acceptedAnswers: ['600'],
        marks: 2,
      },
      {
        id: 'c0580-25',
        numberLabel: '25',
        topic: 'Number',
        prompt: 'Jo invests $5000 at 2% per year compound interest. Calculate the value after 3 years (to 2 d.p.).',
        unit: '$',
        acceptedAnswers: ['5306.04'],
        numericTarget: { min: 5306, max: 5306.1 },
        marks: 2,
      },
    ],
  },

  'edexcel-higher-4ma1': {
    id: 'edexcel-higher-4ma1',
    title: 'OL Higher / Extended Placement Diagnostic',
    shortLabel: 'Edexcel 4MA1/1HR Higher',
    paperSource: 'Pearson Edexcel International GCSE 4MA1/1HR (P72438A)',
    targetGroup: 'Higher Tier / Grade 7–9 Placement',
    calculatorAllowed: true,
    recommendedNextLevel: 'Strong Higher Tier (Grade 7–9 Potential)',
    reinforceLevel: 'Higher Tier Support / Core Review Recommended',
    questions: [
      {
        id: 'ed-1a',
        numberLabel: '1(a)',
        topic: 'Data & Probability',
        prompt: 'Bicycle frame sizes (freq): 30<S≤36 (4), 36<S≤42 (14), 42<S≤48 (18), 48<S≤54 (19), 54<S≤60 (5). Write the modal class.',
        acceptedAnswers: ['48<s<=54', '48<s≤54', '48-54'],
        marks: 1,
      },
      {
        id: 'ed-3',
        numberLabel: '3',
        topic: 'Data & Probability',
        prompt: 'Six ordered numbers: x, 5, y, z, 10, 12 have range 9, median 8, and mode 10. Find x, y, z (e.g. 3, 6, 10).',
        acceptedAnswers: ['3,6,10'],
        marks: 3,
      },
      {
        id: 'ed-4',
        numberLabel: '4',
        topic: 'Number',
        prompt: 'Divya pays 16% off $1600. Yuan pays k% off $1400. They pay the same amount. Find k.',
        acceptedAnswers: ['4', '4%'],
        marks: 3,
      },
      {
        id: 'ed-5',
        numberLabel: '5',
        topic: 'Number',
        prompt: 'C grams of chocolate is shared in ratio 2 : 5 : 8. Difference between largest and smallest share is 390 g. Find C.',
        unit: 'g',
        acceptedAnswers: ['975'],
        marks: 3,
      },
      {
        id: 'ed-6',
        numberLabel: '6',
        topic: 'Algebra',
        prompt: 'Solve simultaneously: x + 2y = 15 and 4x − 6y = 4. Write x, y (e.g. 7, 4).',
        acceptedAnswers: ['7,4', 'x=7,y=4'],
        marks: 3,
      },
      {
        id: 'ed-7b',
        numberLabel: '7(b)',
        topic: 'Number',
        prompt: 'Work out 3 × 10⁵ − 6 × 10⁴ in standard form.',
        acceptedAnswers: ['2.4*10^5', '2.4x10^5', '2.4×10^5', '2.4×10⁵'],
        marks: 2,
      },
      {
        id: 'ed-8b',
        numberLabel: '8(b)(ii)',
        topic: 'Algebra',
        prompt: 'Solve: y² − 3y − 18 = 0. Write the two solutions (e.g. 6, -3).',
        acceptedAnswers: ['6,-3', '-3,6'],
        marks: 2,
      },
      {
        id: 'ed-9',
        numberLabel: '9',
        topic: 'Geometry & Measure',
        prompt: 'Isosceles triangle ABC has AB = 7 cm, AC = BC = y cm, and area 42 cm². Find y.',
        unit: 'cm',
        acceptedAnswers: ['12.5', '25/2'],
        marks: 3,
      },
      {
        id: 'ed-10',
        numberLabel: '10',
        topic: 'Geometry & Measure',
        prompt: 'R and T lie on a circle, centre O. M is midpoint of RT = 12 cm. Angle ROM = 52°. Find the area of the circle (3 s.f.).',
        unit: 'cm²',
        acceptedAnswers: ['182'],
        numericTarget: { min: 181, max: 183 },
        marks: 3,
      },
      {
        id: 'ed-12',
        numberLabel: '12',
        topic: 'Algebra',
        prompt: 'Solve: 2^(−4x) = 32',
        acceptedAnswers: ['-1.25', '-5/4', '-1 1/4'],
        marks: 2,
      },
      {
        id: 'ed-14',
        numberLabel: '14',
        topic: 'Number',
        prompt: 'T = p / r where p = 0.51 (2 s.f.) and r = 6.3 (2 s.f.). Find the upper bound for T (to 4 d.p.).',
        acceptedAnswers: ['0.0824', '0.08240', '103/1250'],
        numericTarget: { min: 0.0823, max: 0.0825 },
        marks: 2,
      },
      {
        id: 'ed-16c',
        numberLabel: '16(c)',
        topic: 'Algebra',
        prompt: 'Express g(x) = 5x² − 20x + 23 in the form a(x − b)² + c.',
        acceptedAnswers: ['5(x-2)^2+3', '5(x-2)²+3'],
        marks: 3,
      },
      {
        id: 'ed-18',
        numberLabel: '18',
        topic: 'Number',
        prompt: 'Solve √3(x − 2√3) = x + 2√3. Give answer in the form a + b√3.',
        acceptedAnswers: ['6+4√3', '6+4sqrt(3)', '6+4sqrt3'],
        marks: 3,
      },
      {
        id: 'ed-23',
        numberLabel: '23',
        topic: 'Algebra',
        prompt: 'G is the point on y = 8x² − 14x − 6 where gradient is 10. Line Q passes through G perpendicular to the tangent. Write Q in form ax + by + c = 0.',
        acceptedAnswers: ['2x+20y+177=0', 'x+10y+88.5=0', '2x+20y=-177', '-2x-20y-177=0'],
        marks: 4,
      },
    ],
  },
};

export interface DiagnosticQuestionScore {
  questionId: string;
  numberLabel: string;
  topic: DiagnosticTopic;
  studentAnswer: string;
  expectedAnswer: string;
  correct: boolean;
  earnedMarks: number;
  maxMarks: number;
}

export interface DiagnosticEvaluationResult {
  trackId: DiagnosticTrackId;
  trackTitle: string;
  earnedMarks: number;
  totalMarks: number;
  percentage: number;
  correctCount: number;
  totalQuestions: number;
  recommendedLevel: string;
  topicBreakdown: Array<{
    topic: DiagnosticTopic;
    earned: number;
    total: number;
    percentage: number;
  }>;
  questionResults: DiagnosticQuestionScore[];
}

function normalizeAnswer(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/−/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/°/g, '')
    .replace(/\$/g, '')
    .replace(/£/g, '')
    .replace(/\s+/g, '');
}

function tryParseSimpleFractionOrNumber(raw: string): number | null {
  const clean = normalizeAnswer(raw).replace(/,/g, '');
  if (!clean) return null;
  const mixed = clean.match(/^(-?\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const num = Number(mixed[2]);
    const den = Number(mixed[3]);
    if (den !== 0) return whole < 0 ? whole - num / den : whole + num / den;
  }
  const frac = clean.match(/^(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/);
  if (frac) {
    const den = Number(frac[2]);
    if (den !== 0) return Number(frac[1]) / den;
  }
  const num = Number(clean);
  return Number.isFinite(num) ? num : null;
}

export function isDiagnosticAnswerCorrect(q: DiagnosticQuestion, studentRaw: string): boolean {
  const normStudent = normalizeAnswer(studentRaw);
  if (!normStudent) return false;

  for (const acc of q.acceptedAnswers) {
    if (normalizeAnswer(acc) === normStudent) return true;
  }

  const studentNum = tryParseSimpleFractionOrNumber(studentRaw);
  if (studentNum !== null) {
    if (q.numericTarget) {
      if (studentNum >= q.numericTarget.min && studentNum <= q.numericTarget.max) {
        return true;
      }
    }
    for (const acc of q.acceptedAnswers) {
      const accNum = tryParseSimpleFractionOrNumber(acc);
      if (accNum !== null && Math.abs(studentNum - accNum) <= 0.001) {
        return true;
      }
    }
  }

  return false;
}

export function evaluateDiagnosticSubmission(
  trackId: DiagnosticTrackId,
  answers: Record<string, string>
): DiagnosticEvaluationResult {
  const track = DIAGNOSTIC_TRACKS[trackId];
  let earnedMarks = 0;
  let totalMarks = 0;
  let correctCount = 0;

  const topicTotals: Record<DiagnosticTopic, { earned: number; total: number }> = {
    Number: { earned: 0, total: 0 },
    Algebra: { earned: 0, total: 0 },
    'Geometry & Measure': { earned: 0, total: 0 },
    'Data & Probability': { earned: 0, total: 0 },
  };

  const questionResults: DiagnosticQuestionScore[] = track.questions.map((q) => {
    const studentAnswer = String(answers?.[q.id] ?? '').trim();
    const correct = isDiagnosticAnswerCorrect(q, studentAnswer);
    const earned = correct ? q.marks : 0;
    totalMarks += q.marks;
    earnedMarks += earned;
    if (correct) correctCount += 1;

    topicTotals[q.topic].total += q.marks;
    topicTotals[q.topic].earned += earned;

    return {
      questionId: q.id,
      numberLabel: q.numberLabel,
      topic: q.topic,
      studentAnswer,
      expectedAnswer: q.acceptedAnswers[0] || '',
      correct,
      earnedMarks: earned,
      maxMarks: q.marks,
    };
  });

  const percentage = totalMarks > 0 ? Math.round((earnedMarks / totalMarks) * 100) : 0;
  const algebraEntry = topicTotals.Algebra;
  const algebraPct =
    algebraEntry.total > 0 ? Math.round((algebraEntry.earned / algebraEntry.total) * 100) : 100;

  let recommendedLevel = track.reinforceLevel;
  if (percentage >= 70 && algebraPct >= 50) {
    recommendedLevel = track.recommendedNextLevel;
  } else if (percentage >= 50) {
    recommendedLevel = `${track.targetGroup} (Borderline — Targeted Gap Support)`;
  }

  const topicBreakdown = (Object.keys(topicTotals) as DiagnosticTopic[])
    .filter((t) => topicTotals[t].total > 0)
    .map((topic) => {
      const { earned, total } = topicTotals[topic];
      return {
        topic,
        earned,
        total,
        percentage: Math.round((earned / total) * 100),
      };
    });

  return {
    trackId: track.id,
    trackTitle: track.title,
    earnedMarks,
    totalMarks,
    percentage,
    correctCount,
    totalQuestions: track.questions.length,
    recommendedLevel,
    topicBreakdown,
    questionResults,
  };
}
