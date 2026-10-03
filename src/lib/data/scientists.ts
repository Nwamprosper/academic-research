/**
 * Curated, static list of scientists and discoveries for the sign-in showcase.
 * Countries use present-day names; two names joined by " / " mean the person and the work
 * are associated with both (birthplace and place of work, or a joint team).
 * Years are negative for BCE; `circa` marks an approximate date; `until` gives the end of a span.
 */

export type ScienceField =
  | "Astronomy"
  | "Biology"
  | "Chemistry"
  | "Computing"
  | "Engineering"
  | "Geography"
  | "Mathematics"
  | "Medicine"
  | "Palaeontology"
  | "Physics"
  | "Social sciences";

export type Scientist = {
  name: string;
  year: number;
  circa?: boolean;
  until?: number;
  country: string;
  field: ScienceField;
  discovery: string;
};

export const SCIENTISTS: Scientist[] = [
  { name: "Euclid", year: -300, circa: true, country: "Egypt (Alexandria)", field: "Mathematics", discovery: "Compiled the Elements, which set out geometry as a system of axioms and proofs." },
  { name: "Archimedes", year: -250, circa: true, country: "Italy (Syracuse, Sicily)", field: "Physics", discovery: "Stated the principle of buoyancy in On Floating Bodies." },
  { name: "Eratosthenes", year: -240, circa: true, country: "Egypt (Alexandria)", field: "Geography", discovery: "Estimated the circumference of the Earth from the angle of shadows at Syene and Alexandria." },
  { name: "Cai Lun", year: 105, country: "China", field: "Engineering", discovery: "Refined papermaking from tree bark, hemp and rags, and presented it to the Han court." },
  { name: "Zhang Heng", year: 132, country: "China", field: "Engineering", discovery: "Built the first known seismoscope to detect the direction of distant earthquakes." },
  { name: "Aryabhata", year: 499, country: "India", field: "Mathematics", discovery: "Wrote the Aryabhatiya, using place-value calculation, approximating pi as 3.1416 and proposing that the Earth rotates." },
  { name: "Brahmagupta", year: 628, country: "India", field: "Mathematics", discovery: "Gave rules for arithmetic with zero and negative numbers in the Brahmasphutasiddhanta." },
  { name: "Muhammad ibn Musa al-Khwarizmi", year: 820, circa: true, country: "Iraq (Baghdad)", field: "Mathematics", discovery: "Wrote the treatise on al-jabr that founded algebra; his name gives us the word 'algorithm'." },
  { name: "Abu al-Qasim al-Zahrawi", year: 1000, circa: true, country: "Spain (al-Andalus)", field: "Medicine", discovery: "Completed Kitab al-Tasrif, a medical encyclopaedia with illustrated surgical instruments." },
  { name: "Ibn al-Haytham", year: 1011, until: 1021, country: "Iraq / Egypt", field: "Physics", discovery: "Wrote the Book of Optics, showing that vision results from light entering the eye and testing ideas by experiment." },
  { name: "Ibn Sina (Avicenna)", year: 1025, country: "Iran", field: "Medicine", discovery: "Completed the Canon of Medicine, a standard medical text in Europe and Asia for centuries." },
  { name: "Bi Sheng", year: 1040, circa: true, country: "China", field: "Engineering", discovery: "Invented movable type made of fired clay for printing." },
  { name: "Shen Kuo", year: 1088, country: "China", field: "Physics", discovery: "Described the magnetic needle compass and magnetic declination in the Dream Pool Essays." },
  { name: "Muhammad al-Idrisi", year: 1154, country: "Morocco / Italy (Sicily)", field: "Geography", discovery: "Produced the Tabula Rogeriana, one of the most accurate world maps of the medieval period." },
  { name: "Ismail al-Jazari", year: 1206, country: "Turkey (Diyarbakır)", field: "Engineering", discovery: "Wrote the Book of Knowledge of Ingenious Mechanical Devices, describing water clocks, pumps and automata." },
  { name: "Ibn al-Nafis", year: 1242, country: "Egypt / Syria", field: "Medicine", discovery: "Described the pulmonary circulation of blood between the heart and the lungs." },
  { name: "Ibn Khaldun", year: 1377, country: "Tunisia / Algeria", field: "Social sciences", discovery: "Completed the Muqaddimah, an early systematic study of society, economics and history." },
  { name: "Nicolaus Copernicus", year: 1543, country: "Poland", field: "Astronomy", discovery: "Published De revolutionibus, placing the Sun rather than the Earth at the centre of the planetary system." },
  { name: "Johannes Kepler", year: 1609, country: "Germany / Czechia (Prague)", field: "Astronomy", discovery: "Published Astronomia nova with the first two laws of planetary motion, including elliptical orbits." },
  { name: "Galileo Galilei", year: 1610, country: "Italy", field: "Astronomy", discovery: "Observed four moons of Jupiter through a telescope and reported them in Sidereus Nuncius." },
  { name: "Antonie van Leeuwenhoek", year: 1676, country: "Netherlands", field: "Biology", discovery: "Reported the first observations of single-celled organisms through his own microscopes." },
  { name: "Isaac Newton", year: 1687, country: "United Kingdom", field: "Physics", discovery: "Published the Principia, setting out the laws of motion and universal gravitation." },
  { name: "Onesimus", year: 1721, country: "United States (colonial Boston)", field: "Medicine", discovery: "Described the West African practice of smallpox inoculation, which was used during Boston's 1721 epidemic." },
  { name: "Carl Linnaeus", year: 1753, country: "Sweden", field: "Biology", discovery: "Published Species Plantarum, establishing two-part (binomial) names for plants." },
  { name: "Antoine Lavoisier", year: 1789, country: "France", field: "Chemistry", discovery: "Published the Traité élémentaire de chimie, stating the conservation of mass in chemical reactions." },
  { name: "Benjamin Banneker", year: 1792, country: "United States", field: "Astronomy", discovery: "Published almanacs based on his own astronomical calculations." },
  { name: "Edward Jenner", year: 1796, country: "United Kingdom", field: "Medicine", discovery: "Showed that inoculation with cowpox protects against smallpox, the basis of vaccination." },
  { name: "Mary Anning", year: 1823, country: "United Kingdom", field: "Palaeontology", discovery: "Found the first complete plesiosaur skeleton on the Dorset coast." },
  { name: "Michael Faraday", year: 1831, country: "United Kingdom", field: "Physics", discovery: "Discovered electromagnetic induction, the principle behind generators and transformers." },
  { name: "Ada Lovelace", year: 1843, country: "United Kingdom", field: "Computing", discovery: "Published notes on Babbage's Analytical Engine, including an algorithm to compute Bernoulli numbers." },
  { name: "Charles Darwin", year: 1859, country: "United Kingdom", field: "Biology", discovery: "Published On the Origin of Species, setting out evolution by natural selection." },
  { name: "James Clerk Maxwell", year: 1865, country: "United Kingdom", field: "Physics", discovery: "Unified electricity, magnetism and light in his dynamical theory of the electromagnetic field." },
  { name: "Gregor Mendel", year: 1866, country: "Czechia (then Austrian Empire)", field: "Biology", discovery: "Published experiments on pea plants that revealed the laws of inheritance." },
  { name: "Dmitri Mendeleev", year: 1869, country: "Russia", field: "Chemistry", discovery: "Arranged the elements in a periodic table and predicted elements not yet discovered." },
  { name: "Robert Koch", year: 1882, country: "Germany", field: "Medicine", discovery: "Identified the bacterium that causes tuberculosis." },
  { name: "Lewis Latimer", year: 1882, country: "United States", field: "Engineering", discovery: "Patented an improved process for manufacturing carbon filaments for electric lamps." },
  { name: "Louis Pasteur", year: 1885, country: "France", field: "Medicine", discovery: "Administered the first rabies vaccine to a human patient." },
  { name: "Santiago Ramón y Cajal", year: 1888, country: "Spain", field: "Biology", discovery: "Showed that the nervous system is made of separate nerve cells, supporting the neuron doctrine." },
  { name: "Wilhelm Röntgen", year: 1895, country: "Germany", field: "Physics", discovery: "Discovered X-rays." },
  { name: "Jagadish Chandra Bose", year: 1895, country: "India", field: "Physics", discovery: "Publicly demonstrated wireless transmission with millimetre-length radio waves in Kolkata." },
  { name: "Marie Curie", year: 1898, country: "Poland / France", field: "Chemistry", discovery: "Discovered the elements polonium and radium with Pierre Curie." },
  { name: "Albert Einstein", year: 1905, country: "Switzerland / Germany", field: "Physics", discovery: "Published the special theory of relativity and explained the photoelectric effect." },
  { name: "Carlos Chagas", year: 1909, country: "Brazil", field: "Medicine", discovery: "Described Chagas disease, its parasite Trypanosoma cruzi and its insect vector." },
  { name: "Ernest Rutherford", year: 1911, country: "New Zealand / United Kingdom", field: "Physics", discovery: "Proposed that the atom has a small, dense, positively charged nucleus." },
  { name: "Henrietta Swan Leavitt", year: 1912, country: "United States", field: "Astronomy", discovery: "Found the period-luminosity relation of Cepheid variable stars, used to measure cosmic distances." },
  { name: "Niels Bohr", year: 1913, country: "Denmark", field: "Physics", discovery: "Proposed a model of the atom with electrons in fixed energy levels." },
  { name: "Emmy Noether", year: 1918, country: "Germany", field: "Mathematics", discovery: "Proved Noether's theorem, linking symmetries in physics to conservation laws." },
  { name: "Srinivasa Ramanujan", year: 1918, country: "India / United Kingdom", field: "Mathematics", discovery: "With G. H. Hardy, derived an asymptotic formula for the number of partitions of an integer." },
  { name: "Meghnad Saha", year: 1920, country: "India", field: "Physics", discovery: "Formulated the Saha ionisation equation, used to interpret the spectra of stars." },
  { name: "Frederick Banting and Charles Best", year: 1921, country: "Canada", field: "Medicine", discovery: "Isolated insulin at the University of Toronto, transforming the treatment of diabetes." },
  { name: "Garrett Morgan", year: 1923, country: "United States", field: "Engineering", discovery: "Patented a three-position traffic signal." },
  { name: "Satyendra Nath Bose", year: 1924, country: "India", field: "Physics", discovery: "Derived the statistics of light quanta, later extended with Einstein as Bose-Einstein statistics." },
  { name: "Cecilia Payne-Gaposchkin", year: 1925, country: "United Kingdom / United States", field: "Astronomy", discovery: "Showed that stars are composed mainly of hydrogen and helium." },
  { name: "Raymond Dart", year: 1925, country: "South Africa", field: "Palaeontology", discovery: "Described the Taung Child, the first fossil of Australopithecus africanus." },
  { name: "C. V. Raman", year: 1928, country: "India", field: "Physics", discovery: "Discovered the Raman effect, the inelastic scattering of light by molecules." },
  { name: "Alexander Fleming", year: 1928, country: "United Kingdom", field: "Medicine", discovery: "Discovered penicillin, the first widely used antibiotic." },
  { name: "Edwin Hubble", year: 1929, country: "United States", field: "Astronomy", discovery: "Showed that distant galaxies are receding, evidence that the universe is expanding." },
  { name: "Subrahmanyan Chandrasekhar", year: 1930, country: "India / United Kingdom", field: "Astronomy", discovery: "Calculated the maximum mass of a white dwarf star, now called the Chandrasekhar limit." },
  { name: "Cicely Williams", year: 1935, country: "Ghana (then Gold Coast)", field: "Medicine", discovery: "Described and named kwashiorkor, a severe form of childhood malnutrition." },
  { name: "Hideki Yukawa", year: 1935, country: "Japan", field: "Physics", discovery: "Predicted the meson as the carrier of the strong nuclear force." },
  { name: "Percy Julian", year: 1935, country: "United States", field: "Chemistry", discovery: "Completed the first total synthesis of physostigmine, a treatment for glaucoma." },
  { name: "Alan Turing", year: 1936, country: "United Kingdom", field: "Computing", discovery: "Described the Turing machine in 'On Computable Numbers', a foundation of computer science." },
  { name: "Max Theiler", year: 1937, country: "South Africa / United States", field: "Medicine", discovery: "Developed the 17D vaccine against yellow fever." },
  { name: "Lise Meitner", year: 1939, country: "Austria / Sweden", field: "Physics", discovery: "With Otto Frisch, gave the physical explanation of nuclear fission." },
  { name: "Ernest Everett Just", year: 1939, country: "United States", field: "Biology", discovery: "Published The Biology of the Cell Surface, showing the role of the cell surface in fertilisation and development." },
  { name: "Charles Drew", year: 1940, country: "United States", field: "Medicine", discovery: "Developed methods for processing and storing blood plasma, enabling large-scale blood banks." },
  { name: "Howard Florey", year: 1940, country: "Australia / United Kingdom", field: "Medicine", discovery: "With Ernst Chain and colleagues, purified penicillin and showed that it cures infections." },
  { name: "César Lattes", year: 1947, country: "Brazil / United Kingdom", field: "Physics", discovery: "Co-discovered the pion, a subatomic particle, with Cecil Powell and Giuseppe Occhialini." },
  { name: "Barbara McClintock", year: 1950, country: "United States", field: "Biology", discovery: "Reported transposable elements ('jumping genes') in maize." },
  { name: "Grace Hopper", year: 1952, country: "United States", field: "Computing", discovery: "Developed the A-0 system, one of the first compilers." },
  { name: "Rosalind Franklin", year: 1952, country: "United Kingdom", field: "Chemistry", discovery: "Produced X-ray diffraction images of DNA, including Photo 51, that revealed its helical form." },
  { name: "James Watson and Francis Crick", year: 1953, country: "United Kingdom", field: "Biology", discovery: "Proposed the double-helix structure of DNA, drawing on data from Rosalind Franklin and Maurice Wilkins." },
  { name: "Thomas Adeoye Lambo", year: 1954, country: "Nigeria", field: "Medicine", discovery: "Founded the Aro Village System, a community-based model of psychiatric care, in Abeokuta." },
  { name: "Chien-Shiung Wu", year: 1957, country: "China / United States", field: "Physics", discovery: "Showed experimentally that parity is not conserved in weak nuclear interactions." },
  { name: "Denis Burkitt", year: 1958, country: "Uganda", field: "Medicine", discovery: "Described the childhood cancer now known as Burkitt lymphoma." },
  { name: "Mary Leakey", year: 1959, country: "Tanzania", field: "Palaeontology", discovery: "Found the 'Zinjanthropus' skull (Paranthropus boisei) at Olduvai Gorge." },
  { name: "Sydney Brenner", year: 1961, country: "South Africa / United Kingdom", field: "Biology", discovery: "Co-discovered messenger RNA with François Jacob and Matthew Meselson." },
  { name: "Katherine Johnson", year: 1962, country: "United States", field: "Mathematics", discovery: "Verified the orbital calculations for John Glenn's Friendship 7 flight." },
  { name: "Allan Cormack", year: 1963, country: "South Africa / United States", field: "Physics", discovery: "Published the mathematical basis of computed tomography (CT scanning)." },
  { name: "Peter Higgs", year: 1964, country: "United Kingdom", field: "Physics", discovery: "Proposed the mechanism that gives particles mass and predicted the Higgs boson." },
  { name: "Christiaan Barnard", year: 1967, country: "South Africa", field: "Medicine", discovery: "Led the first human-to-human heart transplant, at Groote Schuur Hospital in Cape Town." },
  { name: "Jocelyn Bell Burnell", year: 1967, country: "United Kingdom", field: "Astronomy", discovery: "Discovered the first radio pulsars." },
  { name: "Abdus Salam", year: 1968, country: "Pakistan / United Kingdom", field: "Physics", discovery: "Contributed to the electroweak theory unifying the electromagnetic and weak forces." },
  { name: "Dorothy Crowfoot Hodgkin", year: 1969, country: "United Kingdom", field: "Chemistry", discovery: "Determined the three-dimensional structure of insulin by X-ray crystallography." },
  { name: "Vera Rubin", year: 1970, country: "United States", field: "Astronomy", discovery: "With Kent Ford, measured galaxy rotation that pointed to unseen dark matter." },
  { name: "Tu Youyou", year: 1972, country: "China", field: "Medicine", discovery: "Isolated artemisinin, now a leading treatment for malaria." },
  { name: "Mario Molina", year: 1974, country: "Mexico / United States", field: "Chemistry", discovery: "With F. Sherwood Rowland, showed that CFC gases can destroy the ozone layer." },
  { name: "Donald Johanson", year: 1974, country: "Ethiopia (Hadar)", field: "Palaeontology", discovery: "Discovered 'Lucy', a partial skeleton of Australopithecus afarensis, with Tom Gray." },
  { name: "Barry Marshall and Robin Warren", year: 1982, country: "Australia", field: "Medicine", discovery: "Cultured Helicobacter pylori and linked it to gastritis and stomach ulcers." },
  { name: "Françoise Barré-Sinoussi and Luc Montagnier", year: 1983, country: "France", field: "Medicine", discovery: "Isolated the virus later named HIV." },
  { name: "Kary Mullis", year: 1983, country: "United States", field: "Chemistry", discovery: "Invented the polymerase chain reaction (PCR) for copying DNA." },
  { name: "Kamoya Kimeu", year: 1984, country: "Kenya", field: "Palaeontology", discovery: "Found the Turkana Boy, a remarkably complete early human skeleton, near Lake Turkana." },
  { name: "Patricia Bath", year: 1986, country: "United States", field: "Medicine", discovery: "Invented the Laserphaco Probe for laser cataract surgery." },
  { name: "Ahmed Zewail", year: 1987, country: "Egypt / United States", field: "Chemistry", discovery: "Pioneered femtochemistry, observing chemical reactions in real time with ultrashort laser pulses." },
  { name: "Tim Berners-Lee", year: 1989, country: "United Kingdom / Switzerland", field: "Computing", discovery: "Proposed the World Wide Web while working at CERN." },
  { name: "Philip Emeagwali", year: 1989, country: "Nigeria / United States", field: "Computing", discovery: "Won the Gordon Bell Prize for an oil-reservoir simulation on a massively parallel computer." },
  { name: "Yoshinori Ohsumi", year: 1993, country: "Japan", field: "Biology", discovery: "Identified the genes that control autophagy, the cell's recycling system." },
  { name: "Katalin Karikó and Drew Weissman", year: 2005, country: "Hungary / United States", field: "Medicine", discovery: "Showed that modified nucleosides stop synthetic mRNA from triggering inflammation, enabling mRNA vaccines." },
  { name: "Shinya Yamanaka", year: 2006, country: "Japan", field: "Biology", discovery: "Reprogrammed adult cells into induced pluripotent stem cells." },
  { name: "Jennifer Doudna and Emmanuelle Charpentier", year: 2012, country: "United States / Sweden", field: "Biology", discovery: "Showed that CRISPR-Cas9 can be programmed to cut DNA at chosen sites, enabling genome editing." },
];

/** "c. 250 BCE", "1011–1021", "1898". */
export function scientistYear({ year, circa, until }: Pick<Scientist, "year" | "circa" | "until">) {
  const label = (y: number) => (y < 0 ? `${-y} BCE` : y < 1000 ? `${y} CE` : String(y));
  const base = until ? `${label(year)}–${label(until)}` : label(year);
  return circa ? `c. ${base}` : base;
}
