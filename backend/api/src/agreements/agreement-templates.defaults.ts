import { AgreementType } from '@lcw/shared';

export interface DefaultTemplateSeed {
  templateKey: string;
  agreementType: AgreementType;
  title: string;
  subtitle: string;
  defaultPaymentTerms: string;
  defaultWarrantyConditions: string;
  defaultAmcConditions: string;
  footerText: string;
  sections: Array<{
    key: string;
    order: number;
    title: string;
    enabled: boolean;
    clauses: string[];
  }>;
}

export const DEFAULT_AGREEMENT_TEMPLATES: DefaultTemplateSeed[] = [
  {
    templateKey: 'CCTV_SECURITY_INSTALLATION',
    agreementType: AgreementType.CCTV_INSTALLATION,
    title: 'CCTV & Security Systems Installation Agreement',
    subtitle: 'IP / HD Surveillance Cameras, NVR/DVR, Storage & Access Control Execution',
    defaultPaymentTerms: '40% Advance on confirmation, 40% upon material delivery at site, 20% upon NVR commissioning and mobile view handover.',
    defaultWarrantyConditions: 'OEM manufacturer warranty on cameras/NVR hardware and 12 months workmanship warranty on cabling and termination.',
    defaultAmcConditions: 'Optional post-warranty preventive health check and NVR retention audit contract available.',
    footerText: 'LIFTCRAFT WORKS • Elevators • CCTV & Security • Electrical Services',
    sections: [
      { key: 'company_info', order: 1, title: 'Company Information', enabled: true, clauses: ['Executed by LIFTCRAFT WORKS through its authorized CCTV & Security engineering division.'] },
      { key: 'agreement_meta', order: 2, title: 'Agreement Number and Date', enabled: true, clauses: ['This Agreement becomes effective on the stated Agreement Date upon execution or confirmation.'] },
      { key: 'customer_info', order: 3, title: 'Customer Information', enabled: true, clauses: ['Customer billing name, mobile, email, GSTIN (if applicable), and registered billing address govern invoicing and statutory tax reporting.'] },
      { key: 'site_address', order: 4, title: 'Installation Site Address', enabled: true, clauses: ['All equipment supply, cabling, and mounting activities shall be carried out strictly at the designated installation premises.'] },
      { key: 'scope_of_work', order: 5, title: 'Scope of Work', enabled: true, clauses: ['Supply, positioning, mounting, termination, configuration, and commissioning of cameras, NVR/DVR, PoE switches, and storage per agreed camera schedule.'] },
      { key: 'equipment_specs', order: 6, title: 'CCTV Equipment Specifications', enabled: true, clauses: ['Camera sensors, weatherproof ratings, IR night vision range, and lens focal length shall conform to the approved hardware table.'] },
      { key: 'camera_schedule', order: 7, title: 'Camera Schedule', enabled: true, clauses: ['Detailed point-by-point camera placement and quantity schedule is annexed in the Camera Schedule table of this agreement.'] },
      { key: 'dvr_nvr_specs', order: 8, title: 'DVR / NVR Specifications', enabled: true, clauses: ['Recorder channel capacity, decoding throughput, HDMI/VGA local output, and mobile remote viewing configuration as specified in the technical section.'] },
      { key: 'storage_capacity', order: 9, title: 'Storage Capacity', enabled: true, clauses: ['Surveillance-grade hard drive storage installed for configured recording days at stated resolution and bitrate.'] },
      { key: 'cabling_accessories', order: 10, title: 'Cabling and Accessories', enabled: true, clauses: ['PVC/HDPE conduits, Cat6 / 3+1 coaxial cabling, BNC/RJ45 connectors, weatherproof junction boxes, and power supplies per site layout.'] },
      { key: 'installation_charges', order: 11, title: 'Installation Charges', enabled: true, clauses: ['Installation labour, height access, terminations, and NVR configuration charges are itemized in the Pricing table.'] },
      { key: 'gst_tax_details', order: 12, title: 'GST and Tax Details', enabled: true, clauses: ['Goods and Services Tax (CGST/SGST for intra-state or IGST for inter-state) is calculated cleanly on taxable value without duplication.'] },
      { key: 'payment_schedule', order: 13, title: 'Payment Schedule', enabled: true, clauses: ['Payments shall follow the agreed milestone schedule prior to material dispatch and commissioning handover.'] },
      { key: 'project_timeline', order: 14, title: 'Project Timeline', enabled: true, clauses: ['Installation commences upon mobilization advance clearance and unimpeded site access readiness.'] },
      { key: 'warranty_conditions', order: 15, title: 'Warranty Conditions', enabled: true, clauses: ['Hardware warranty is governed by OEM serial policy; physical damage, electrical surges, or third-party tampering are excluded.'] },
      { key: 'maintenance_service', order: 16, title: 'Maintenance and Service', enabled: true, clauses: ['Preventive cleaning, firmware updates, and HDD health checks post-warranty require an active AMC schedule.'] },
      { key: 'customer_responsibilities', order: 17, title: 'Customer Responsibilities', enabled: true, clauses: ['Customer shall provide continuous stable UPS/mains power, internet router port for remote viewing, and lockable rack/cabinet space.'] },
      { key: 'company_responsibilities', order: 18, title: 'Company Responsibilities', enabled: true, clauses: ['Company shall deploy trained security technicians, label cables neatly, configure mobile viewing access, and train authorized client staff.'] },
      { key: 'exclusions', order: 19, title: 'Exclusions', enabled: true, clauses: ['Civil chasing/wall plastering, external ISP broadband subscription, static IP charges, and high-voltage mains extension are excluded unless explicitly quoted.'] },
      { key: 'completion_handover', order: 20, title: 'Completion and Handover', enabled: true, clauses: ['Upon live demonstration of all camera feeds, recording playback, and mobile app access, handover shall be signed off.'] },
      { key: 'cancellation_termination', order: 21, title: 'Cancellation and Termination', enabled: true, clauses: ['Material already procured or installed on site prior to written cancellation shall remain payable at full agreed cost.'] },
      { key: 'dispute_resolution', order: 22, title: 'Dispute Resolution', enabled: true, clauses: ['Both parties shall resolve disputes amicably within 15 days; unresolved matters fall under Hyderabad, Telangana jurisdiction.'] },
      { key: 'customer_acceptance', order: 23, title: 'Customer Acceptance', enabled: true, clauses: ['The Customer confirms inspection and acceptance of technical quantities, commercial terms, and exclusions herein.'] },
      { key: 'authorized_signatures', order: 24, title: 'Authorized Signatures', enabled: true, clauses: ['Signed and executed by authorized representatives of Customer and LIFTCRAFT WORKS.'] },
    ],
  },
  {
    templateKey: 'LIFT_ELEVATOR_INSTALLATION',
    agreementType: AgreementType.ELEVATOR_INSTALLATION,
    title: 'Lift & Elevator Supply, Installation & Commissioning Agreement',
    subtitle: 'Passenger, Home, Hospital & Goods Elevators — Turnkey Engineering Execution',
    defaultPaymentTerms: '30% Advance on signing, 40% prior to material dispatch, 20% upon mechanical erection, 10% on testing and handover.',
    defaultWarrantyConditions: '12 months comprehensive equipment warranty from commissioning date against manufacturing and installation defects.',
    defaultAmcConditions: 'Complimentary preventive servicing during warranty period; Annual Maintenance Contract (AMC) terms available post-warranty.',
    footerText: 'LIFTCRAFT WORKS • Elevators • CCTV & Security • Electrical Services',
    sections: [
      { key: 'company_info', order: 1, title: 'Company Information', enabled: true, clauses: ['Executed by LIFTCRAFT WORKS, vertical mobility and elevator engineering division.'] },
      { key: 'agreement_meta', order: 2, title: 'Agreement Number and Date', enabled: true, clauses: ['Reference agreement code and effective commencement date.'] },
      { key: 'customer_info', order: 3, title: 'Customer Information', enabled: true, clauses: ['Legal billing entity/owner contact, GST details, and registered address.'] },
      { key: 'site_address', order: 4, title: 'Project Site Address', enabled: true, clauses: ['Hoistway and elevator equipment installation address.'] },
      { key: 'lift_type', order: 5, title: 'Lift Type', enabled: true, clauses: ['MRL / Traction / Hydraulic / Pitless configuration per detailed Lift Technical Schedule.'] },
      { key: 'passenger_goods_lift', order: 6, title: 'Passenger / Goods Lift Classification', enabled: true, clauses: ['Classification (Passenger, Home/Villa, Hospital/Stretcher, or Goods Elevator) per lift unit schedule.'] },
      { key: 'lift_capacity', order: 7, title: 'Lift Capacity', enabled: true, clauses: ['Rated passenger count and safe working load (kg) per unit table.'] },
      { key: 'number_of_floors', order: 8, title: 'Number of Floors', enabled: true, clauses: ['Total structural building floors served (e.g., G+4 / B+G+5).'] },
      { key: 'number_of_stops', order: 9, title: 'Number of Stops & Openings', enabled: true, clauses: ['Exact landing stops and single/through door opening configuration.'] },
      { key: 'lift_speed', order: 10, title: 'Lift Speed', enabled: true, clauses: ['Rated contract travel speed (m/s) with VVVF smooth acceleration and deceleration.'] },
      { key: 'door_type', order: 11, title: 'Door Type', enabled: true, clauses: ['Automatic centre-opening / telescopic / SS glass or hairline finish doors as specified.'] },
      { key: 'machine_controller', order: 12, title: 'Machine and Controller Details', enabled: true, clauses: ['Gearless PMSM / geared traction machine, integrated microprocessor VVVF controller, and ARD backup system.'] },
      { key: 'technical_specs', order: 13, title: 'Technical Specifications', enabled: true, clauses: ['Detailed multi-lift specification matrix annexed in the Lift Technical Schedule section.'] },
      { key: 'materials_accessories', order: 14, title: 'Materials and Accessories', enabled: true, clauses: ['Guide rails, brackets, governor, buffers, safety gear, COP/LOP displays, and cabin finishes.'] },
      { key: 'scope_of_supply', order: 15, title: 'Scope of Supply', enabled: true, clauses: ['Company supplies complete elevator machinery, cabin assembly, landing frames, electrical harness, and control cabinet.'] },
      { key: 'civil_work_resp', order: 16, title: 'Civil Work Responsibilities', enabled: true, clauses: ['Client provides plumb RCC/brick lift shaft, pit waterproofing, structural steel/beam pockets, sill grouting, and fascia finishing.'] },
      { key: 'electrical_req', order: 17, title: 'Electrical Requirements', enabled: true, clauses: ['Client provides dedicated 3-phase power feeder with isolators/RCCB and independent dual copper/GI earthing pits to shaft/machine room.'] },
      { key: 'installation_charges', order: 18, title: 'Installation Charges', enabled: true, clauses: ['Erection, rigging, wiring, and commissioning charges included in the Commercial Summary.'] },
      { key: 'gst_details', order: 19, title: 'GST Details', enabled: true, clauses: ['Applicable statutory GST charged accurately per intra-state (CGST+SGST) or inter-state (IGST) supply rules.'] },
      { key: 'payment_milestones', order: 20, title: 'Payment Milestones', enabled: true, clauses: ['Stage-linked payment milestones govern factory dispatch and site erection progress.'] },
      { key: 'delivery_schedule', order: 21, title: 'Delivery Schedule', enabled: true, clauses: ['Material dispatch starts post GAD approval, shaft readiness confirmation, and dispatch milestone payment.'] },
      { key: 'installation_timeline', order: 22, title: 'Installation Timeline', enabled: true, clauses: ['Installation weeks counted from clear, dry, electrified shaft handover date.'] },
      { key: 'testing_commissioning', order: 23, title: 'Testing and Commissioning', enabled: true, clauses: ['Overload safety test, overspeed governor verification, ARD rescue test, and leveling calibration performed prior to handover.'] },
      { key: 'warranty_conditions', order: 24, title: 'Warranty Conditions', enabled: true, clauses: ['Covers manufacturing/workmanship defects; excludes water seepage in pit, grid voltage surges, and unauthorized third-party servicing.'] },
      { key: 'amc_maintenance', order: 25, title: 'AMC and Maintenance', enabled: true, clauses: ['Scheduled monthly maintenance keeps safety interlocks compliant; formal AMC proposal issued prior to warranty expiry.'] },
      { key: 'safety_compliance', order: 26, title: 'Safety and Compliance Requirements', enabled: true, clauses: ['Applicable statutory lift inspection submissions, local authority filings, and compliance documents are tracked per project applicability listed in specifications.'] },
      { key: 'customer_responsibilities', order: 27, title: 'Customer Responsibilities', enabled: true, clauses: ['Provide secure lockable ground-floor storage for lift kits, continuous site electricity for welding/hoisting, and scaffolding inside shaft.'] },
      { key: 'company_responsibilities', order: 28, title: 'Company Responsibilities', enabled: true, clauses: ['Provide GAD engineering drawings, certified installation crew, PPE safety enforcement, and user rescue key orientation.'] },
      { key: 'exclusions', order: 29, title: 'Exclusions', enabled: true, clauses: ['Civil shaft alterations, pit dewatering, scaffolding, generator AMF interfacing cables beyond controller terminals, and statutory fees unless itemized.'] },
      { key: 'handover_acceptance', order: 30, title: 'Handover and Acceptance', enabled: true, clauses: ['Joint completion inspection sign-off transfers beneficial operational custody to the Customer.'] },
      { key: 'cancellation_termination', order: 31, title: 'Cancellation and Termination', enabled: true, clauses: ['Custom-fabricated cabins and dispatched shaft materials remain billable upon cancellation.'] },
      { key: 'dispute_resolution', order: 32, title: 'Dispute Resolution', enabled: true, clauses: ['Disputes not resolved mutually within 15 days are subject to courts in Hyderabad, Telangana.'] },
      { key: 'authorized_signatures', order: 33, title: 'Authorized Signatures', enabled: true, clauses: ['Executed by Customer and LIFTCRAFT WORKS Authorized Signatory.'] },
    ],
  },
  {
    templateKey: 'ELECTRICAL_SERVICES_INSTALLATION',
    agreementType: AgreementType.ELECTRICAL_WORK,
    title: 'Electrical Installation & Engineering Services Agreement',
    subtitle: 'HT/LT Cabling, Distribution Boards, Panels, Lighting, Earthing & Safety Audits',
    defaultPaymentTerms: '30% Mobilization Advance, 50% upon cabling/panel installation progress, 20% upon megger/earth testing and handover.',
    defaultWarrantyConditions: '12 months workmanship warranty on terminations, DB dressing, and panel installations.',
    defaultAmcConditions: 'Optional annual panel tightening, load balancing, and thermal inspection AMC.',
    footerText: 'LIFTCRAFT WORKS • Elevators • CCTV & Security • Electrical Services',
    sections: [
      { key: 'company_info', order: 1, title: 'Company Information', enabled: true, clauses: ['Executed by LIFTCRAFT WORKS electrical engineering division.'] },
      { key: 'agreement_meta', order: 2, title: 'Agreement Number and Date', enabled: true, clauses: ['Document reference code and execution date.'] },
      { key: 'customer_info', order: 3, title: 'Customer Information', enabled: true, clauses: ['Customer legal name, contact details, GSTIN, and billing address.'] },
      { key: 'project_site', order: 4, title: 'Project Site', enabled: true, clauses: ['Building / industrial premises covered under this electrical scope.'] },
      { key: 'scope_electrical', order: 5, title: 'Scope of Electrical Work', enabled: true, clauses: ['Turnkey point wiring, sub-main cabling, DB/LT panel erection, lighting, earthing, and testing per BOQ.'] },
      { key: 'wiring_specs', order: 6, title: 'Wiring Specifications', enabled: true, clauses: ['FRLS copper conductor multi-strand wiring routed in ISI-marked PVC/GI conduits as per load calculation.'] },
      { key: 'cable_specs', order: 7, title: 'Cable Specifications', enabled: true, clauses: ['Armoured / unarmoured XLPE aluminium/copper power cables properly glanded, lugged, and dressed.'] },
      { key: 'switches_accessories', order: 8, title: 'Switches and Accessories', enabled: true, clauses: ['Modular switches, industrial sockets, weatherproof boxes, and MCB/RCCB protection per schedule.'] },
      { key: 'distribution_boards', order: 9, title: 'Distribution Boards', enabled: true, clauses: ['Double-door SPN/TPN distribution boards with circuit identification feruling and RCCB/ELCB protection.'] },
      { key: 'electrical_panels', order: 10, title: 'Electrical Panels', enabled: true, clauses: ['Main LT, AMF, APFC, or sub-distribution panels fabricated with proper busbar rating and ventilation.'] },
      { key: 'lighting_fixtures', order: 11, title: 'Lighting and Fixtures', enabled: true, clauses: ['Indoor, commercial, facade, and emergency backup lighting installation and circuit testing.'] },
      { key: 'earthing_protection', order: 12, title: 'Earthing and Protection', enabled: true, clauses: ['Copper/GI plate or chemical earthing pits with test links and lightning arrester bonding where quoted.'] },
      { key: 'labour_charges', order: 13, title: 'Labour Charges', enabled: true, clauses: ['Skilled electrician labour, supervisor visits, chasing/pulling/termination charges per BOQ line items.'] },
      { key: 'material_charges', order: 14, title: 'Material Charges', enabled: true, clauses: ['Supplied cables, switchgear, panels, and consumables itemized clearly in the Material & Service Pricing table.'] },
      { key: 'gst_details', order: 15, title: 'GST Details', enabled: true, clauses: ['Statutory GST computed transparently on taxable value without double-counting.'] },
      { key: 'payment_schedule', order: 16, title: 'Payment Schedule', enabled: true, clauses: ['Progressive payments released per milestone completion and joint measurement verification.'] },
      { key: 'work_timeline', order: 17, title: 'Work Completion Timeline', enabled: true, clauses: ['Work proceeds according to civil wall readiness and approved Single Line Diagram / layout availability.'] },
      { key: 'testing_inspection', order: 18, title: 'Testing and Inspection', enabled: true, clauses: ['Insulation resistance (megger), phase sequence, earth pit impedance, and RCCB trip tests conducted before energization.'] },
      { key: 'warranty_conditions', order: 19, title: 'Warranty Conditions', enabled: true, clauses: ['12-month workmanship guarantee; OEM switchgear defects covered directly under manufacturer warranty policy.'] },
      { key: 'maintenance', order: 20, title: 'Maintenance', enabled: true, clauses: ['Periodic terminal tightening, load audit, and thermography maintenance offered via AMC post handover.'] },
      { key: 'safety_responsibilities', order: 21, title: 'Safety Responsibilities', enabled: true, clauses: ['Strict LOTO isolation, insulated tooling, PPE gear, and CEA safety compliance enforced throughout site execution.'] },
      { key: 'exclusions', order: 22, title: 'Exclusions', enabled: true, clauses: ['Utility DISCOM liaison, transformer civil plinths, masonry patchwork after core cutting, and excess unplanned fixtures unless amended.'] },
      { key: 'handover', order: 23, title: 'Handover', enabled: true, clauses: ['Test readings log and as-built DB schedule delivered upon final commissioning sign-off.'] },
      { key: 'termination', order: 24, title: 'Termination', enabled: true, clauses: ['Measured executed work and supplied site material remain payable in full upon early termination.'] },
      { key: 'dispute_resolution', order: 25, title: 'Dispute Resolution', enabled: true, clauses: ['All disputes unresolved through mutual consultation fall under Hyderabad, Telangana jurisdiction.'] },
      { key: 'authorized_signatures', order: 26, title: 'Authorized Signatures', enabled: true, clauses: ['Executed by Customer and LIFTCRAFT WORKS Authorized Signatory.'] },
    ],
  },
];
