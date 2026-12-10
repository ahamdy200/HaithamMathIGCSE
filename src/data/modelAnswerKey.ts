export interface ModelAnswerKeyData {
  title: string;
  topic: string;
  totalMarks: number;
  text: string;
  isCustom: boolean;
  updatedAt?: string;
  pdfUrl?: string;
  fileName?: string;
  questionCount?: number;
  isProcessing?: boolean;
  ocrError?: string;
}

export const EMPTY_MODEL_ANSWER_KEY: ModelAnswerKeyData = {
  title: 'No Active Model Answer Key Selected',
  topic: 'Upload a Key PDF or click Edit / Switch Template',
  totalMarks: 0,
  questionCount: 0,
  isCustom: false,
  pdfUrl: '',
  fileName: '',
  text: '',
};

export const PEARSON_EDEXCEL_EXAM_1_KEY: ModelAnswerKeyData = {
  title: 'Pearson Edexcel IGCSE / OL Modular Mathematics (4MA1) — Monthly Exam 1 (Complete Model Answers)',
  topic: 'Algebra & Pure Mathematics (Questions 1–26)',
  totalMarks: 75,
  questionCount: 26,
  isCustom: true,
  pdfUrl: '/assets/model-keys/pearson-edexcel-igcse-monthly-exam-1-model-answers.pdf',
  fileName: 'pearson-edexcel-igcse-monthly-exam-1-model-answers.pdf',
  text: "Pearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\nPearson Edexcel IGCSE\nOL Modular Mathematics (4MA1)\nMonthly Exam 1 (OL 2027) \u0016 Complete Model Answers\nExam Details: Total Marks: 75 | Time Allowed: 90 Minutes | Questions: 26\nPurpose: Full worked solutions with step-by-step methodology ([M1] Method, [A1] Accuracy marks)\ndesigned for teacher correction and student feedback.\nSECTION A: Foundational Algebra Skills (Questions 1\u00155)\nQuestion 1 (2 Marks)\nExpand and simplify completely: 3(2x − 5) − 2(x − 4)\nDetailed Step-by-Step Solution:\n1. Step 1 (Expand brackets): Multiply 3 into the \u001crst bracket and −2 into the second bracket:\n3(2x − 5) − 2(x − 4) = 6x − 15 − 2x + 8 [M1]\n2. Step 2 (Collect like terms): Group the x-terms and constant terms:\n(6x − 2x) + (−15 + 8) = 4x − 7 [A1]\nFinal Answer\nAnswer: 4x − 7\nQuestion 2 (2 Marks)\nFactorise completely: 15ab2 − 10a2b\nDetailed Step-by-Step Solution:\n1. Step 1 (Identify Highest Common Factor): The HCF of numbers 15 and 10 is 5. The HCF of\nvariables ab2 and a2b is ab. Thus, HCF = 5ab. [M1]\n2. Step 2 (Factor out 5ab): Divide each term by 5ab:\n15ab2 − 10a2b = 5ab(3b − 2a) [A1]\nFinal Answer\nAnswer: 5ab(3b − 2a)\nQuestion 3 (2 Marks)\nSolve the linear equation: 3x + 2\n4 = 5\nO\u001ecial Model Answer Key & Mark Scheme Page 1 of 15\n\n-- 1 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\nDetailed Step-by-Step Solution:\n1. Step 1 (Clear the denominator): Multiply both sides of the equation by 4:\n3x + 2 = 5 × 4 =⇒ 3x + 2 = 20 [M1]\n2. Step 2 (Isolate x): Subtract 2 from both sides and divide by 3:\n3x = 18 =⇒ x = 18\n3 = 6 [A1]\nFinal Answer\nAnswer: x = 6\nQuestion 4 (2 Marks)\nSolve the linear inequality: 5x − 7 ≤ 3x + 9\nDetailed Step-by-Step Solution:\n1. Step 1 (Collect x terms on LHS): Subtract 3x from both sides:\n5x − 3x − 7 ≤ 9 =⇒ 2x − 7 ≤ 9 [M1]\n2. Step 2 (Isolate x): Add 7 to both sides and divide by 2:\n2x ≤ 16 =⇒ x ≤ 8 [A1]\nFinal Answer\nAnswer: x ≤ 8\nQuestion 5 (2 Marks)\nMake t the subject of the formula: v = u + at\nDetailed Step-by-Step Solution:\n1. Step 1 (Isolate at term): Subtract u from both sides:\nv − u = at =⇒ at = v − u [M1]\n2. Step 2 (Divide by a):\nt = v − u\na [A1]\nFinal Answer\nAnswer: t = v − u\na\nO\u001ecial Model Answer Key & Mark Scheme Page 2 of 15\n\n-- 2 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\nSECTION B: Core Higher Tier Skills (Questions 6\u001512)\nQuestion 6 (2 Marks)\nExpand and simplify completely: (2x + 3)(x − 5)\nDetailed Step-by-Step Solution:\n1. Step 1 (Expand using FOIL):\n(2x + 3)(x − 5) = 2x(x) + 2x(−5) + 3(x) + 3(−5) = 2x2 − 10x + 3x − 15 [M1]\n2. Step 2 (Combine like terms):\n2x2 − 7x − 15 [A1]\nFinal Answer\nAnswer: 2x2 − 7x − 15\nQuestion 7 (2 Marks)\nFactorise completely: x2 − 9x + 20\nDetailed Step-by-Step Solution:\n1. Step 1 (Find factor pairs of +20 that sum to −9): The pair is −4 and −5 since (−4)×(−5) = 20\nand (−4) + (−5) = −9. [M1]\n2. Step 2 (Write in factored form):\n(x − 4)(x − 5) [A1]\nFinal Answer\nAnswer: (x − 4)(x − 5)\nQuestion 8 (3 Marks)\nExpress as a single fraction in its simplest form: 2\nx + 1 + 3\nx − 2\nDetailed Step-by-Step Solution:\n1. Step 1 (Find common denominator (x + 1)(x − 2)):\n2(x − 2) + 3(x + 1)\n(x + 1)(x − 2) [M1]\n2. Step 2 (Expand and simplify numerator):\n2(x − 2) + 3(x + 1) = 2x − 4 + 3x + 3 = 5x − 1 [M1]\n3. Step 3 (Write single fraction): 5x − 1\n(x + 1)(x − 2) [A1]\nO\u001ecial Model Answer Key & Mark Scheme Page 3 of 15\n\n-- 3 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\nFinal Answer\nAnswer: 5x − 1\n(x + 1)(x − 2)\nQuestion 9 (3 Marks)\nSolve the quadratic equation by factorisation: x2 + 2x − 15 = 0\nDetailed Step-by-Step Solution:\n1. Step 1 (Factorise quadratic): Find factors of −15 that sum to +2: +5 and −3.\n(x + 5)(x − 3) = 0 [M1, M1]\n2. Step 2 (Set factors to zero and solve):\nx + 5 = 0 =⇒ x = −5 or x − 3 = 0 =⇒ x = 3 [A1]\nFinal Answer\nAnswer: x = −5 or x = 3\nQuestion 10 (3 Marks)\nSolve the compound linear inequality: −5 < 3x + 1 ≤ 13\nDetailed Step-by-Step Solution:\n1. Step 1 (Subtract 1 from all parts):\n−5 − 1 < 3x ≤ 13 − 1 =⇒ −6 < 3x ≤ 12 [M1]\n2. Step 2 (Divide all parts by 3):\n−6\n3 < 3x\n3 ≤ 12\n3 =⇒ −2 < x ≤ 4 [M1, A1]\nFinal Answer\nAnswer: −2 < x ≤ 4\nO\u001ecial Model Answer Key & Mark Scheme Page 4 of 15\n\n-- 4 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\nQuestion 11 (3 Marks)\nRearrange the formula to make x the subject: y = 2x + 5\nx − 3\nDetailed Step-by-Step Solution:\n1. Step 1 (Multiply by denominator (x − 3)):\ny(x − 3) = 2x + 5 =⇒ yx − 3y = 2x + 5 [M1]\n2. Step 2 (Collect x terms on LHS and group):\nyx − 2x = 3y + 5 =⇒ x(y − 2) = 3y + 5 [M1]\n3. Step 3 (Divide by (y − 2)):\nx = 3y + 5\ny − 2 [A1]\nFinal Answer\nAnswer: x = 3y + 5\ny − 2\nQuestion 12 (3 Marks)\nSolve the linear simultaneous equations: 3x + 2y = 16 and 2x − 3y = 2\nDetailed Step-by-Step Solution:\n1. Step 1 (Scale equations to eliminate y): Multiply Eq(1) by 3 and Eq(2) by 2:\n9x + 6y = 48 and 4x − 6y = 4 [M1]\n2. Step 2 (Add scaled equations):\n(9x + 4x) = 48 + 4 =⇒ 13x = 52 =⇒ x = 4 [M1]\n3. Step 3 (Substitute x = 4 to \u001cnd y):\n3(4) + 2y = 16 =⇒ 12 + 2y = 16 =⇒ 2y = 4 =⇒ y = 2 [A1]\nFinal Answer\nAnswer: x = 4, y = 2\nO\u001ecial Model Answer Key & Mark Scheme Page 5 of 15\n\n-- 5 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\nSECTION C: Advanced Higher Mastery (Questions 13\u001518)\nQuestion 13 (3 Marks)\nExpand and simplify completely: (3x − 2y)2 − (2x + y)(x − 3y)\nDetailed Step-by-Step Solution:\n1. Step 1 (Expand (3x − 2y)2):\n(3x − 2y)2 = 9x2 − 12xy + 4y2 [M1]\n2. Step 2 (Expand (2x + y)(x − 3y)):\n(2x + y)(x − 3y) = 2x2 − 6xy + xy − 3y2 = 2x2 − 5xy − 3y2 [M1]\n3. Step 3 (Subtract second expansion from \u001crst):\n(9x2 − 12xy + 4y2) − (2x2 − 5xy − 3y2) = 9x2 − 12xy + 4y2 − 2x2 + 5xy + 3y2\n= 7x2 − 7xy + 7y2 [A1]\nFinal Answer\nAnswer: 7x2 − 7xy + 7y2\nQuestion 14 (3 Marks)\nFactorise completely: 6x2 − 11x − 10\nDetailed Step-by-Step Solution:\n1. Step 1 (Find factors of 6 × (−10) = −60 that sum to −11): The pair is −15 and +4. [M1]\n2. Step 2 (Split middle term and group):\n6x2 − 15x + 4x − 10 = 3x(2x − 5) + 2(2x − 5) [M1]\n3. Step 3 (Factor out (2x − 5)):\n(2x − 5)(3x + 2) [A1]\nFinal Answer\nAnswer: (2x − 5)(3x + 2)\nQuestion 15 (3 Marks)\nSimplify the algebraic fraction completely: 2x2 − 8\nx2 + 5x + 6\nDetailed Step-by-Step Solution:\n1. Step 1 (Factorise numerator): Take out 2 then use di\u001berence of two squares:\n2(x2 − 4) = 2(x − 2)(x + 2) [M1]\nO\u001ecial Model Answer Key & Mark Scheme Page 6 of 15\n\n-- 6 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\n2. Step 2 (Factorise denominator):\nx2 + 5x + 6 = (x + 2)(x + 3) [M1]\n3. Step 3 (Cancel common factor (x + 2)):\n2(x − 2)(x + 2)\n(x + 2)(x + 3) = 2(x − 2)\nx + 3 [A1]\nFinal Answer\nAnswer: 2(x − 2)\nx + 3\nQuestion 16 (3 Marks)\nSolve the algebraic fraction equation: 4\nx − 2 − 3\nx + 1 = 1\nDetailed Step-by-Step Solution:\n1. Step 1 (Clear denominators by multiplying by (x − 2)(x + 1)):\n4(x + 1) − 3(x − 2) = 1(x − 2)(x + 1) [M1]\n2. Step 2 (Expand and form quadratic equation):\n4x + 4 − 3x + 6 = x2 − x − 2 =⇒ x + 10 = x2 − x − 2 =⇒ x2 − 2x − 12 = 0 [M1]\n3. Step 3 (Factorise and solve):\n(x − 4)(x + 3) = 0 =⇒ x = 4 or x = −3 [A1]\nFinal Answer\nAnswer: x = 4 or x = −3\nO\u001ecial Model Answer Key & Mark Scheme Page 7 of 15\n\n-- 7 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\nQuestion 17 (3 Marks)\nSolve the quadratic inequality: x2 − 3x − 10 > 0\nDetailed Step-by-Step Solution:\n1. Step 1 (Find critical values by setting expression to 0):\nx2 − 3x − 10 = 0 =⇒ (x − 5)(x + 2) = 0 =⇒ x = 5 and x = −2 [M1]\n2. Step 2 (Determine valid region for > 0): Since coe\u001ecient of x2 is positive, the curve opens\nupwards. Positive region is strictly outside the roots. [M1]\n3. Step 3 (Write solution):\nx < −2 or x > 5 [A1]\nFinal Answer\nAnswer: x < −2 or x > 5\nQuestion 18 (3 Marks)\nMake x the subject of the formula: r =\nr 3x + 1\nx − 2\nDetailed Step-by-Step Solution:\n1. Step 1 (Square both sides to remove square root):\nr2 = 3x + 1\nx − 2 =⇒ r2(x − 2) = 3x + 1 [M1]\n2. Step 2 (Expand and group x terms on LHS):\nr2x − 2r2 = 3x + 1 =⇒ r2x − 3x = 2r2 + 1 =⇒ x(r2 − 3) = 2r2 + 1 [M1]\n3. Step 3 (Isolate x):\nx = 2r2 + 1\nr2 − 3 [A1]\nFinal Answer\nAnswer: x = 2r2 + 1\nr2 − 3\nO\u001ecial Model Answer Key & Mark Scheme Page 8 of 15\n\n-- 8 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\nSECTION D: Extension Problem Solving (Questions 19\u001522)\nQuestion 19 (3 Marks)\nExpand and simplify the triple binomial product completely: (2x + 1)(x − 3)(3x + 2)\nDetailed Step-by-Step Solution:\n1. Step 1 (Expand \u001crst pair of brackets):\n(2x + 1)(x − 3) = 2x2 − 6x + x − 3 = 2x2 − 5x − 3 [M1]\n2. Step 2 (Multiply result by third bracket (3x + 2)):\n(2x2 − 5x − 3)(3x + 2) = 2x2(3x + 2) − 5x(3x + 2) − 3(3x + 2) [M1]\n= 6x3 + 4x2 − 15x2 − 10x − 9x − 6\n3. Step 3 (Combine like terms):\n6x3 − 11x2 − 19x − 6 [A1]\nFinal Answer\nAnswer: 6x3 − 11x2 − 19x − 6\nQuestion 20 (3 Marks)\nFactorise the expression completely by substitution or expansion: 2(x − 3)2 − 5(x − 3) − 3\nDetailed Step-by-Step Solution:\n1. Step 1 (Substitute u = x − 3):\n2u2 − 5u − 3 [M1]\n2. Step 2 (Factorise quadratic in u):\n(2u + 1)(u − 3) [M1]\n3. Step 3 (Substitute back u = x − 3 and simplify):\n[2(x − 3) + 1][(x − 3) − 3] = [2x − 6 + 1][x − 6] = (2x − 5)(x − 6) [A1]\nFinal Answer\nAnswer: (2x − 5)(x − 6)\nQuestion 21 (3 Marks)\nSolve the non-unit quadratic inequality: 3x2 − 10x − 8 ≤ 0\nDetailed Step-by-Step Solution:\n1. Step 1 (Find critical values by setting quadratic to 0):\n3x2 − 10x − 8 = 0 =⇒ (3x + 2)(x − 4) = 0 =⇒ x = − 2\n3 and x = 4 [M1, M1]\nO\u001ecial Model Answer Key & Mark Scheme Page 9 of 15\n\n-- 9 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\n2. Step 2 (Determine enclosed region for ≤ 0):\n− 2\n3 ≤ x ≤ 4 [A1]\nFinal Answer\nAnswer: − 2\n3 ≤ x ≤ 4\nO\u001ecial Model Answer Key & Mark Scheme Page 10 of 15\n\n-- 10 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\nQuestion 22 (4 Marks)\nSolve the non-linear simultaneous equations: y = 2x − 3 and x2 + y2 = 18\nDetailed Step-by-Step Solution:\n1. Step 1 (Substitute linear equation into circle equation):\nx2 + (2x − 3)2 = 18 [M1]\n2. Step 2 (Expand and form standard quadratic equation):\nx2 + 4x2 − 12x + 9 = 18 =⇒ 5x2 − 12x − 9 = 0 [M1]\n3. Step 3 (Solve quadratic for x):\n(5x + 3)(x − 3) = 0 =⇒ x = 3 or x = −0.6\n\u0012\n− 3\n5\n\u0013\n[A1]\n4. Step 4 (Calculate corresponding y values using y = 2x − 3):\n When x = 3 =⇒ y = 2(3) − 3 = 3\n When x = −0.6 =⇒ y = 2(−0.6) − 3 = −1.2 − 3 = −4.2\n[A1]\nFinal Answer\nAnswer: (x = 3, y = 3) and (x = −0.6, y = −4.2)\nO\u001ecial Model Answer Key & Mark Scheme Page 11 of 15\n\n-- 11 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\nSECTION E: Advanced Algebra Challenge (Questions 23\u001526)\nQuestion 23 (4 Marks)\nShow that the expression simpli\u001ces to 1 for all valid values of x:\nx2 − 9\n2x2 + 5x − 3 ÷ x2 − 3x\n2x2 − x = 1\nDetailed Step-by-Step Solution:\n1. Step 1 (Factorise all four quadratic/algebraic terms):\n x2 − 9 = (x − 3)(x + 3)\n 2x2 + 5x − 3 = (2x − 1)(x + 3)\n x2 − 3x = x(x − 3)\n 2x2 − x = x(2x − 1)\n[M1, M1]\n2. Step 2 (Invert second fraction and multiply):\n(x − 3)(x + 3)\n(2x − 1)(x + 3) × x(2x − 1)\nx(x − 3) [M1]\n3. Step 3 (Cancel all common factors in numerator and denominator):\n= (x − 3)(x + 3)\n(2x − 1)(x + 3) × x(2x − 1)\nx(x − 3) = 1 [A1]\nFinal Answer\nProof Complete: Expression simpli\u001ces exactly to 1.\nQuestion 24 (4 Marks)\nGiven the formula: y = x2 + 11\n2x2 − 3\n(a) Make x the subject of the formula.\n(b) Hence, \u001cnd the exact positive value of x when y = 3.\nDetailed Step-by-Step Solution:\n1. Part (a) \u0015 Rearrange for x:\n Multiply by denominator: y(2x2 − 3) = x2 + 11 =⇒ 2yx2 − 3y = x2 + 11 [M1]\n Collect x2 terms: 2yx2 − x2 = 3y + 11 =⇒ x2(2y − 1) = 3y + 11\n Divide and take square root: x2 = 3y+11\n2y−1 =⇒ x =\nq 3y+11\n2y−1 [M1, A1]\n2. Part (b) \u0015 Substitute y = 3:\nx =\ns\n3(3) + 11\n2(3) − 1 =\nr 9 + 11\n6 − 1 =\nr 20\n5 = √4 = 2 [A1]\nO\u001ecial Model Answer Key & Mark Scheme Page 12 of 15\n\n-- 12 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\nFinal Answer\n(a) x =\nr 3y + 11\n2y − 1 (b) x = 2\nO\u001ecial Model Answer Key & Mark Scheme Page 13 of 15\n\n-- 13 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\nQuestion 25 (4 Marks)\nSolve the simultaneous quadratic inequality system: 2x2 − 7x − 15 ≤ 0 AND x2 − 4x + 3 > 0.\nState the complete set of values of x that satisfy both inequalities.\nDetailed Step-by-Step Solution:\n1. Step 1 (Solve 2x2 − 7x − 15 ≤ 0):\n(2x + 3)(x − 5) ≤ 0 =⇒ Critical values x = − 3\n2 , 5 =⇒ − 3\n2 ≤ x ≤ 5 [M1, A1]\n2. Step 2 (Solve x2 − 4x + 3 > 0):\n(x − 1)(x − 3) > 0 =⇒ Critical values x = 1, 3 =⇒ x < 1 or x > 3 [M1]\n3. Step 3 (Find intersection of both inequalities):\n Lower region: [− 3\n2 , 5] ∩ (−∞, 1) =⇒ − 3\n2 ≤ x < 1\n Upper region: [− 3\n2 , 5] ∩ (3, ∞) =⇒ 3 < x ≤ 5\n[A1]\nFinal Answer\nAnswer: − 3\n2 ≤ x < 1 or 3 < x ≤ 5\nQuestion 26 (5 Marks)\nSolve the non-linear simultaneous equations containing product terms:\n2x − y = 5 and 2x2 − xy − y2 = 9\nDetailed Step-by-Step Solution:\n1. Step 1 (Rearrange linear equation for y):\ny = 2x − 5 [M1]\n2. Step 2 (Substitute into quadratic equation):\n2x2 − x(2x − 5) − (2x − 5)2 = 9 [M1]\n3. Step 3 (Expand and collect like terms):\n2x2 − (2x2 − 5x) − (4x2 − 20x + 25) = 9\n2x2 − 2x2 + 5x − 4x2 + 20x − 25 = 9 =⇒ −4x2 + 25x − 34 = 0\n4x2 − 25x + 34 = 0 [M1]\n4. Step 4 (Solve quadratic for x):\n(4x − 17)(x − 2) = 0 =⇒ x = 2 or x = 17\n4 = 4.25 [A1]\n5. Step 5 (Find corresponding y values using y = 2x − 5):\nO\u001ecial Model Answer Key & Mark Scheme Page 14 of 15\n\n-- 14 of 15 --\n\nPearson Edexcel IGCSE / OL Modular Mathematics\tMonthly Exam 1 (OL 2027) \u0016 Model Answers\n When x = 2 =⇒ y = 2(2) − 5 = −1\n When x = 4.25 =⇒ y = 2(4.25) − 5 = 8.5 − 5 = 3.5\n[A1]\nFinal Answer\nAnswer: (x = 2, y = −1) and (x = 4.25, y = 3.5)\nO\u001ecial Model Answer Key & Mark Scheme Page 15 of 15\n\n-- 15 of 15 --\n\n",
};

export const DEFAULT_CAMBRIDGE_BIDMAS_KEY: ModelAnswerKeyData = {
  title: 'Chapter 1: Numbers — Lesson 1: Order of Operations (BIDMAS)',
  topic: 'Order of Operations (BIDMAS)',
  totalMarks: 10,
  questionCount: 7,
  isCustom: false,
  pdfUrl: '/assets/aistudio/order-of-operations-model-answer-key_202610250939_18187_be349899.pdf',
  fileName: 'order-of-operations-model-answer-key_202610250939_18187_be349899.pdf',
  text: `CHAPTER 1: NUMBERS — LESSON 1: ORDER OF OPERATIONS (BIDMAS)
Teacher Resource: Mr. Haitham Hussien — Subject: IGCSE / Lower Secondary Mathematics

Fundamental Rule: BIDMAS / BODMAS Priority Order:
1. Brackets / Parentheses ( )
2. Indices / Powers / Roots (x^2, sqrt(x))
3. Division & Multiplication (Left to right)
4. Addition & Subtraction (Left to right)

Questions & Official Mark Schemes:
QUESTION 1 (April/2018/Paper 1/ Q.4) [1 Mark]
A teacher asks her class to work out the answer to: 8 + 12 / 4
Mike says that the answer is 5. He is wrong. Explain why Mike is wrong.
Model Solution: Mike calculated from left to right: (8 + 12) / 4 = 20 / 4 = 5.
According to BIDMAS, division takes priority over addition: 12 / 4 = 3, then 8 + 3 = 11.
Mark Scheme [1 Mark]: Correct explanation explicitly stating that division takes priority over addition (or showing 11 with 12 / 4 = 3 first).

QUESTION 2 (Oct./2019/Paper 1/ Q.3) [1 Mark]
Work out: 5 * (4^2 + 2 - 12)
Model Solution:
Inside brackets: 4^2 = 16. Then 16 + 2 - 12 = 18 - 12 = 6.
Outside brackets: 5 * 6 = 30.
Mark Scheme [1 Mark]: Final correct value of 30 (with working shown).

QUESTION 3 (April/2020/Paper 1/ Q.1) [1 Mark]
Work out the value of: 5^2 + sqrt(121)
Model Solution:
5^2 = 25. sqrt(121) = 11.
25 + 11 = 36.
Mark Scheme [1 Mark]: Final correct answer 36.

QUESTION 4 (Oct./2022/Paper 1/ Q.26) [2 Marks]
Work out: (23 - 3 * 3)^2
Model Solution:
Multiplication inside bracket first: 3 * 3 = 9.
Bracket simplifies to: 23 - 9 = 14.
Square the result: 14^2 = 196.
Mark Scheme:
[M1] Method mark for correctly evaluating inside the bracket to get 14 (e.g. showing 23 - 9 = 14 or 14^2).
[A1] Accuracy mark for final correct value of 196.

QUESTION 5 (April/2019/Paper 1/ Q.20 Core) [1 Mark]
Calculate the value of: 2 + 8(40 - 5)
Model Solution:
Inside bracket: 40 - 5 = 35.
Multiplication: 8 * 35 = 280.
Addition: 2 + 280 = 282.
Mark Scheme [1 Mark]: Final correct answer 282.

QUESTION 6 (April/2016/Paper 1/ Q.19) [2 Marks]
Put one set of brackets in each calculation to make the answer correct.
(a) 4 + 9 * 6 - 4 = 22 -> Answer: 4 + 9 * (6 - 4) = 22 [1 Mark]
(b) 24 / 12 - 8 + 2 = 4 -> Answer: 24 / (12 - 8 + 2) = 4 [1 Mark]

QUESTION 7 (Core) [2 Marks]
Put one pair of brackets in each statement to make it correct.
(a) 10 - 4 / 2 + 18 = 21 -> Answer: (10 - 4) / 2 + 18 = 21 [1 Mark]
(b) 7 * 3 + 1 + 2 = 30 -> Answer: 7 * (3 + 1) + 2 = 30 [1 Mark]

Total Marks: 10 Marks`,
};

export const MODEL_KEY_TEMPLATES: Record<string, ModelAnswerKeyData> = {
  edexcel_monthly_1: PEARSON_EDEXCEL_EXAM_1_KEY,
  bidmas: DEFAULT_CAMBRIDGE_BIDMAS_KEY,
  algebra: {
    title: 'Chapter 2: Algebra — Linear Equations & Expansion',
    topic: 'Linear Equations & Expansion',
    totalMarks: 10,
    questionCount: 5,
    isCustom: true,
    text: `CHAPTER 2: ALGEBRA — LESSON 1: LINEAR EQUATIONS & EXPANSION
Teacher Resource: Cambridge IGCSE Mathematics Marking Rubric

QUESTION 1 [2 Marks]
Solve the equation: 3(2x - 4) = 18
Model Solution:
Expand brackets: 6x - 12 = 18 [M1].
Add 12 to both sides: 6x = 30.
Divide by 6: x = 5 [A1].
Mark Scheme: [M1] Correct expansion or division by 3. [A1] Final answer x = 5.

QUESTION 2 [2 Marks]
Solve: 5x + 7 = 2x + 19
Model Solution:
Subtract 2x: 3x + 7 = 19.
Subtract 7: 3x = 12 [M1].
Divide by 3: x = 4 [A1].
Mark Scheme: [M1] Rearranging terms with variable on one side. [A1] Final answer x = 4.

QUESTION 3 [2 Marks]
Expand and simplify: (x + 3)(x - 5)
Model Solution:
FOIL: x^2 - 5x + 3x - 15 [M1].
Combine like terms: x^2 - 2x - 15 [A1].
Mark Scheme: [M1] At least 3 terms correct. [A1] Fully simplified x^2 - 2x - 15.

QUESTION 4 [2 Marks]
Factorise completely: 6x^2 + 9x
Model Solution:
Find HCF: 3x.
Factor out: 3x(2x + 3) [2 Marks].
Mark Scheme: [M1] Partial factorisation such as x(6x + 9) or 3(2x^2 + 3x). [A1] Complete 3x(2x + 3).

QUESTION 5 [2 Marks]
Given 2(y - 3) = 14, find the value of y.
Model Solution:
y - 3 = 7 -> y = 10 (or 2y - 6 = 14 -> 2y = 20 -> y = 10).
Mark Scheme: [M1] Correct first step. [A1] y = 10.

Total Marks: 10 Marks`,
  },
  blank: {
    title: 'Custom Assignment / Exam Solution Key',
    topic: 'Custom Assessment',
    totalMarks: 20,
    questionCount: 5,
    isCustom: true,
    text: `ASSIGNMENT TITLE: [Enter Assignment / Chapter Title Here]
Teacher / Examiner: [Enter Name]

QUESTION 1 [Marks: 2]
Question: [Enter Question 1 text or formula]
Model Solution: [Enter the correct step-by-step working and final answer]
Mark Scheme: [Specify [M1] method marks, [A1] accuracy marks, or criteria]

QUESTION 2 [Marks: 2]
Question: [Enter Question 2 text or formula]
Model Solution: [Enter correct solution]
Mark Scheme: [M1] for step 1, [A1] for final value

Total Marks: 4 Marks`,
  },
};
