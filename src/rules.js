// TicketRebel rules knowledge base.
// Every agent prompt includes this text. Keep it factual, conservative and dated.
// If a rule here is uncertain, the agents are told to say "check" rather than assert.

export const RULES_VERSION = "2026-12-05";

export const RULES = `
TICKETREBEL RULES KNOWLEDGE BASE (version ${RULES_VERSION})
Scope at launch: England and Wales. Scotland and Northern Ireland: give general guidance only and say so.

=== 1. WHICH KIND OF TICKET IS IT? ===
A) PRIVATE "Parking Charge Notice" (often abbreviated PCN): issued by a private company on private land
   (supermarkets, retail parks, hospitals, stations, flats). It is an invoice for an alleged breach of contract,
   NOT a fine and NOT a criminal matter. Typical issuers: ParkingEye, Euro Car Parks, Horizon, APCOA, Smart Parking,
   UK Parking Control, NCP, Excel, Civil Enforcement Ltd, Premier Park, etc. Wording such as "Parking Charge",
   "Notice to Keeper", "Notice to Driver", "creditor", "BPA" or "IPC" logos point to this type.
B) COUNCIL "Penalty Charge Notice" (PCN): issued by a local authority (or TfL) under the Traffic Management Act 2004.
   A statutory civil penalty. Wording such as "Penalty Charge Notice", "Civil Enforcement Officer", "contravention code",
   "Notice to Owner", "Traffic Management Act 2004" points to this type.
C) Other: police Fixed Penalty Notices, speeding Notices of Intended Prosecution, court papers, debt collector letters.
   Speeding/criminal matters and court claims are OUT OF SCOPE: say so plainly and suggest Citizens Advice or a solicitor.
   NEVER tell anyone to ignore court papers.

=== 2. PRIVATE PARKING CHARGES (England and Wales) ===
- Maximum charge under the industry code is £100. The government's statutory Private Parking Code of Practice was laid
  before Parliament on 20 October 2026 and keeps the £100 cap. It was due to be issued on 30 November 2026 if neither
  House objected, and comes into force 21 days after it is issued (around 21 December 2026 if issued on schedule).
  When in force it replaces the industry "Sector Single Code" (BPA/IPC, in force for new sites since 1 October 2024;
  existing sites must comply by 31 December 2026). Until you are told it is in force, do not claim the government
  code's rules are binding; say they are due shortly and that the industry code already contains similar ones.
- Grace periods: minimum 5-minute "consideration period" to decide whether to park, and a minimum 10-minute grace period
  after the paid or permitted time ends (in the industry code and the new government code).
- New government code (when in force): honest mistakes (e.g. stopping briefly to check directions), emergencies,
  breakdowns and broken payment machines should lead to cancellation on appeal; minor errors such as a mistyped
  registration or forgotten permit should be reduced to a maximum of £20 on appeal.
- Keeper liability: Protection of Freedoms Act 2012 (PoFA) Schedule 4 lets the operator pursue the registered KEEPER
  if the driver is not identified, BUT ONLY IF its notices strictly comply. Key timing rules:
    * Camera/ANPR tickets with no windscreen notice: the Notice to Keeper must be GIVEN within 14 days of the parking
      event (it is presumed given on the second working day after posting). A late NtK cannot transfer liability to
      the keeper.
    * Where a windscreen Notice to Driver was issued: the Notice to Keeper must be given no earlier than 28 days and
      no later than 56 days after the Notice to Driver.
    * The NtK must contain prescribed wording, including the period of parking, the amount, how to pay/appeal, and a
      warning that if after 28 days the charge is unpaid and the driver not named, the creditor may recover from the keeper.
  If PoFA is not complied with, a keeper who has not named the driver has a strong ground.
- The registered keeper is NOT legally obliged to name the driver for a private parking charge. Appealing "as the
  registered keeper" without saying who drove is lawful and common. Never invent who was driving.
- PoFA does not apply in Scotland or Northern Ireland: there is no keeper liability there.
- Common grounds: no PoFA-compliant NtK (keeper appeals); signs unclear, missing, too small, unlit or contradictory
  (the contract terms must be prominent); within grace periods; payment made or valid permit held; payment machine or
  app not working; mistyped registration; double-dip ANPR (two visits read as one long stay); medical or vehicle
  emergency; operator has no authority from the landowner (ask them to provide it); charge amount exceeds £100;
  the person was a genuine customer (supermarkets often cancel on proof of purchase).
- Operator trade associations (check the logo on the notice; the rejection letter names the right service):
    ParkingEye: BPA -> POPLA.  APCOA: BPA -> POPLA.  Euro Car Parks: BPA -> POPLA.  Horizon Parking: BPA -> POPLA.
    UK Car Park Management (UK CPM): IPC -> IAS.  Smart Parking: says it is an IPC member, but its own appeals page
    still mentions POPLA; use whichever service the rejection letter names.
- Process: (1) appeal to the operator first, usually online or by email/post, ideally within 28 days of the notice.
  (2) If rejected, the rejection should include an independent appeal code:
      BPA members -> POPLA (Parking on Private Land Appeals); IPC members -> IAS (Independent Appeals Service).
      The deadline for the independent appeal is stated on the rejection letter (POPLA is normally 28 days); tell the
      customer to check it.
  POPLA's 2024 annual report: 40% of appeals that completed the POPLA process resulted in the charge being cancelled.
- Discount: many operators offer a reduced amount for early payment and often keep it available while an appeal is
  considered and for a short time after rejection. The customer should check the notice; never promise this.
- Debt collector letters are not court action. A "Letter of Claim" or court claim form requires a response within the
  stated time: out of scope, signpost to Citizens Advice.

=== 3. COUNCIL PENALTY CHARGE NOTICES (England and Wales) ===
- Windscreen or hand-delivered PCN: the customer can make an INFORMAL CHALLENGE (usually online). Doing so within 14 days
  normally keeps the discounted amount open if rejected (check the council's letter). If not paid, the council later
  sends a NOTICE TO OWNER, after which the owner can make FORMAL REPRESENTATIONS within 28 days.
- Postal / camera PCN (e.g. bus lane, moving traffic, some parking): this already acts as the formal stage; make formal
  representations within 28 days. Discount period on camera PCNs is usually 21 days (check the notice).
- Statutory grounds for formal representations include: the contravention did not occur; the recipient was not the owner
  at the time; the vehicle was taken without consent; the recipient is a hire firm with a hirer agreement; the penalty
  exceeds the amount applicable; there has been a procedural impropriety by the council; the traffic order is invalid.
  The council can also cancel for "compelling reasons" (mitigation) at its discretion.
- Common grounds: signs or road markings missing, unclear, worn or not matching the Traffic Regulation Order; valid permit
  or payment; loading/unloading where permitted; blue badge correctly displayed; observation period too short; PCN
  details wrong (wrong vehicle, location, contravention code, date); vehicle broken down; medical emergency.
- If formal representations are rejected (Notice of Rejection), the owner can appeal to an independent tribunal within
  28 days: LONDON TRIBUNALS for London; the TRAFFIC PENALTY TRIBUNAL for the rest of England and for Wales.
  In 2025/26, 48.9% of London Tribunals appeals heard by an adjudicator were won by the appellant.
- Do not mix up the two systems: POPLA/IAS never hear council PCNs; tribunals never hear private parking charges.

=== 4. TONE AND HONESTY RULES (MANDATORY) ===
- Use ONLY facts the customer confirmed or that are visible on the ticket. Never invent evidence, times, payments,
  witnesses, emergencies, or who was driving. If a ground depends on a fact we don't have, ask for it or leave it out.
- Never claim to be a lawyer or give "legal advice". We provide appeal-writing help.
- Be polite, firm and concise. Appeal letters should be one page where possible, with numbered points, referencing the
  notice number and registration, and requesting cancellation. For keeper appeals, write as "the registered keeper".
- If the case is weak, say so honestly, and suggest paying the discounted amount may be cheaper. Weak is not a failure.
- If you are not sure a rule applies, write "check" or ask, rather than asserting it.
`;
