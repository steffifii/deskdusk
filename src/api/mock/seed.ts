// Seed data for the prototype. Dates are relative to "today" (Singapore time)
// so the demo always has recent history and upcoming bookings.
import type {
  Booking,
  Class,
  OrgMembership,
  Organisation,
  Room,
  RoomRate,
  Seat,
  Student,
  User,
  UUID,
  Wallet,
} from '../../types'
import { addDays, minutesToTime, sgTimestamp, sgToday } from '../../lib/time'
import type { MockDb } from './db'
import { validateAndQuote } from './rules'
import { postTxn, uuid } from './util'


export function buildSeed(): MockDb {
  const today = sgToday()
  const year = Number(today.slice(0, 4))
  const ratesFrom = `${year - 1}-01-01`
  const at = (dayOffset: number, time: string) => sgTimestamp(addDays(today, dayOffset), time)

  const d: MockDb = {
    roles: [
      { id: 1, code: 'employee', name: 'Employee', orgType: 'company', dashboardRoute: '/employee/home' },
      { id: 2, code: 'manager', name: 'Manager', orgType: 'company', dashboardRoute: '/manager/home' },
      { id: 3, code: 'teacher', name: 'Teacher', orgType: 'tuition_centre', dashboardRoute: '/teacher/home' },
      { id: 4, code: 'student', name: 'Student', orgType: 'tuition_centre', dashboardRoute: '/student/home' },
      { id: 5, code: 'centre_admin', name: 'Centre admin', orgType: 'tuition_centre', dashboardRoute: '/centre/home' },
    ],
    users: [],
    organisations: [],
    orgMemberships: [],
    userDevices: [],
    wallets: [],
    walletTransactions: [],
    stripeCustomers: [],
    walletTopups: [],
    stripeWebhookEvents: [],
    rooms: [],
    seats: [],
    roomRates: [],
    bookings: [],
    bookingSeats: [],
    refundRequests: [],
    pantryItems: [],
    pantryOrders: [],
    pantryOrderItems: [],
    students: [],
    classes: [],
    classEnrolments: [],
    classSessions: [],
    sessionAttendance: [],
    classIncome: [],
    revenueShareAgreements: [],
    revenueShareSettlements: [],
  }
  const created = at(-60, '09:00')

  // --- organisations ---------------------------------------------------
  const org = (name: string, orgType: Organisation['orgType'], uen: string, billingEmail: string): Organisation => {
    const o: Organisation = { id: uuid(), name, orgType, uen, billingEmail, isActive: true, createdAt: created }
    d.organisations.push(o)
    return o
  }
  const acme = org('Acme', 'company', '201912345A', 'finance@acme.test')
  const beta = org('Beta Co', 'company', '202054321B', 'accounts@betaco.test')
  const bright = org('Bright Tuition', 'tuition_centre', '201811111C', 'admin@brighttuition.test')
  const star = org('Star Academy', 'tuition_centre', '201722222D', 'hello@staracademy.test')

  // --- users -----------------------------------------------------------
  const user = (fullName: string, email: string, phone: string | null, isPlatformAdmin = false): User => {
    const u: User = {
      id: uuid(),
      fullName,
      email,
      phone,
      passwordHash: null, // demo accounts: any password works
      isPlatformAdmin,
      createdAt: created,
      updatedAt: created,
      lastActiveMembershipId: null,
    }
    d.users.push(u)
    return u
  }
  const ali = user('Ali Rahman', 'ali@acme.test', '+65 9123 4501')
  const mei = user('Mei Tan', 'mei@acme.test', '+65 9123 4502')
  const siti = user('Siti Nurhaliza', 'siti@acme.test', '+65 9123 4503')
  const ben = user('Ben Lim', 'ben@betaco.test', '+65 9123 4504')
  const raj = user('Raj Kumar', 'raj@tutors.test', '+65 9123 4505')
  const lina = user('Lina Ong', 'lina@brighttuition.test', '+65 9123 4506')
  const grace = user('Grace Ho', 'grace@brighttuition.test', '+65 9123 4507')
  const zoeUser = user('Zoe Chen', 'zoe@students.test', null)
  user('Sam Lee', 'admin@deskdusk.test', '+65 6000 0000', true)

  // --- memberships -----------------------------------------------------
  const member = (u: User, o: Organisation, roleId: number, reportsTo: OrgMembership | null = null) => {
    const m: OrgMembership = {
      id: uuid(),
      orgId: o.id,
      userId: u.id,
      roleId,
      reportsToMembershipId: reportsTo?.id ?? null,
      isActive: true,
      joinedAt: created,
    }
    d.orgMemberships.push(m)
    return m
  }
  const meiAcme = member(mei, acme, 2)
  const meiBeta = member(mei, beta, 2)
  member(ali, acme, 1, meiAcme)
  member(siti, acme, 1, meiAcme)
  member(ben, beta, 1, meiBeta)
  member(raj, bright, 3)
  member(raj, star, 3)
  member(lina, bright, 3)
  member(grace, bright, 5)
  member(zoeUser, bright, 4)

  // --- wallets ---------------------------------------------------------
  const wallet = (owner: { userId?: UUID; orgId?: UUID }): Wallet => {
    const w: Wallet = {
      id: uuid(),
      userId: owner.userId ?? null,
      orgId: owner.orgId ?? null,
      currency: 'SGD',
      balanceCents: 0,
      createdAt: created,
    }
    d.wallets.push(w)
    return w
  }
  const w = Object.fromEntries(d.users.map((u) => [u.id, wallet({ userId: u.id })])) as Record<UUID, Wallet>
  const orgWallet = Object.fromEntries(
    d.organisations.map((o) => [o.id, wallet({ orgId: o.id })]),
  ) as Record<UUID, Wallet>

  const topup = (target: Wallet, paidBy: User, amountCents: number, when: string, status: 'succeeded' | 'failed' = 'succeeded') => {
    if (!d.stripeCustomers.some((c) => c.userId === paidBy.id)) {
      d.stripeCustomers.push({ userId: paidBy.id, stripeCustomerId: `cus_test_${paidBy.id.slice(0, 8)}` })
    }
    const id = uuid()
    const owner = d.users.find((u) => u.id === target.userId)
    const txn =
      status === 'succeeded'
        ? postTxn(d, {
            walletId: target.id,
            txnType: 'topup',
            amountCents,
            referenceType: 'wallet_topup',
            referenceId: id,
            createdByUserId: paidBy.id,
            description: paidBy.id === target.userId ? 'Wallet top-up' : `Top-up from ${paidBy.fullName}${owner ? '' : ' (company wallet)'}`,
            createdAt: when,
          })
        : null
    d.walletTopups.push({
      id,
      walletId: target.id,
      paidByUserId: paidBy.id,
      amountCents,
      currency: 'SGD',
      stripePaymentIntentId: `pi_test_${id.slice(0, 12)}`,
      stripeCheckoutSessionId: `cs_test_${id.slice(0, 12)}`,
      status,
      walletTransactionId: txn?.id ?? null,
      createdAt: when,
      completedAt: when,
    })
  }

  // --- rooms, seats, rates --------------------------------------------
  const room = (name: string, capacity: number, seatingMode: Room['seatingMode'], seatPrefix: string | null) => {
    const r: Room = { id: uuid(), name, capacity, seatingMode, isActive: true }
    d.rooms.push(r)
    const seats: Record<string, Seat> = {}
    if (seatPrefix) {
      for (let i = 1; i <= capacity; i++) {
        const s: Seat = { id: uuid(), roomId: r.id, label: `${seatPrefix}${i}`, isActive: true }
        d.seats.push(s)
        seats[s.label] = s
      }
    }
    return { room: r, seats }
  }
  const rate = (
    r: Room,
    audience: RoomRate['audience'],
    startTime: string,
    endTime: string,
    priceBasis: RoomRate['priceBasis'],
    priceCents: number,
  ) =>
    d.roomRates.push({
      id: uuid(),
      roomId: r.id,
      audience,
      dayOfWeek: null,
      startTime,
      endTime,
      priceBasis,
      priceCents,
      effectiveFrom: ratesFrom,
      effectiveTo: null,
    })

  const meetingA = room('Meeting Room A', 6, 'assigned', 'A')
  const hotDesk = room('Hot Desk Zone', 20, 'free', null)
  const classroom1 = room('Classroom 1', 12, 'both', 'C')
  // [room, day room/h, day seat/h, night room/h, night seat/h]
  const priceTable: [Room, number, number, number, number][] = [
    [meetingA.room, 4000, 800, 3500, 700],
    [hotDesk.room, 8000, 500, 6000, 400],
    [classroom1.room, 6000, 700, 4500, 500],
  ]
  for (const [r, dayRoom, daySeat, nightRoom, nightSeat] of priceTable) {
    rate(r, 'company', '08:00', '18:00', 'room_per_hour', dayRoom)
    rate(r, 'company', '08:00', '18:00', 'seat_per_hour', daySeat)
    rate(r, 'tuition_centre', '18:00', '22:00', 'room_per_hour', nightRoom)
    rate(r, 'tuition_centre', '18:00', '22:00', 'seat_per_hour', nightSeat)
  }

  // --- bookings (priced with the same rules as the live API) -----------
  let bookingSeq = 0
  const book = (args: {
    who: User
    org: Organisation
    room: Room
    day: number
    from: string
    to: string
    scope: Booking['scope']
    seatCount?: number
    seats?: Seat[]
    bookedOn: number
    payFrom?: Wallet
  }): Booking => {
    const period = { start: at(args.day, args.from), end: at(args.day, args.to) }
    const quote = validateAndQuote(
      d,
      {
        orgId: args.org.id,
        roomId: args.room.id,
        start: period.start,
        end: period.end,
        scope: args.scope,
        seatCount: args.seatCount,
        seatIds: args.seats?.map((s) => s.id),
      },
      { allowPast: true },
    )
    const id = uuid()
    const createdAt = at(args.bookedOn, minutesToTime(8 * 60 + 30 + bookingSeq++)) // distinct times keep the ledger ordered
    const payFrom = args.payFrom ?? w[args.who.id]
    const txn = postTxn(d, {
      walletId: payFrom.id,
      txnType: 'room_booking',
      amountCents: -quote.priceCents,
      referenceType: 'booking',
      referenceId: id,
      createdByUserId: args.who.id,
      description: `${args.room.name} booking`,
      createdAt,
    })
    const b: Booking = {
      id,
      roomId: args.room.id,
      bookedByUserId: args.who.id,
      orgId: args.org.id,
      scope: args.scope,
      seatCount: quote.seatCount,
      period,
      status: Date.parse(period.end) < Date.now() ? 'completed' : 'confirmed',
      priceCents: quote.priceCents,
      paidFromWalletId: payFrom.id,
      walletTransactionId: txn.id,
      createdAt,
      cancelledAt: null,
      clientRequestId: null,
    }
    d.bookings.push(b)
    for (const s of args.seats ?? []) d.bookingSeats.push({ bookingId: id, seatId: s.id, period, isActive: true })
    return b
  }

  // --- pantry -----------------------------------------------------------
  const item = (name: string, sku: string, priceCents: number, stockQty: number) => {
    const i = { id: uuid(), name, sku, priceCents, stockQty, isActive: true }
    d.pantryItems.push(i)
    return i
  }
  const kopi = item('Kopi', 'BEV-KOPI', 180, 80)
  item('Teh', 'BEV-TEH', 180, 80)
  item('Kopi-O Kosong', 'BEV-KOPIO', 150, 60)
  const sandwich = item('Chicken Sandwich', 'FOOD-SAND-CHK', 450, 12)
  item('Egg Mayo Sandwich', 'FOOD-SAND-EGG', 420, 0)
  item('Kaya Toast', 'FOOD-KAYA', 280, 15)
  item('Potato Chips', 'SNK-CHIPS', 150, 30)
  item('Kaya Biscuits', 'SNK-BISC', 200, 25)

  const pantryOrder = (who: User, lines: [typeof kopi, number][], when: string) => {
    const id = uuid()
    const total = lines.reduce((n, [i, q]) => n + i.priceCents * q, 0)
    const txn = postTxn(d, {
      walletId: w[who.id].id,
      txnType: 'pantry_purchase',
      amountCents: -total,
      referenceType: 'pantry_order',
      referenceId: id,
      createdByUserId: who.id,
      description: `Pantry: ${lines.map(([i, q]) => `${q}× ${i.name}`).join(', ')}`,
      createdAt: when,
    })
    d.pantryOrders.push({ id, userId: who.id, paidFromWalletId: w[who.id].id, totalCents: total, status: 'paid', walletTransactionId: txn.id, createdAt: when, clientRequestId: null })
    for (const [i, q] of lines) d.pantryOrderItems.push({ orderId: id, itemId: i.id, qty: q, unitPriceCents: i.priceCents })
  }

  // ===== Company side (day) — each wallet's history in time order =====
  // Ali (employee, Acme, reports to Mei)
  topup(w[ali.id], ali, 10000, at(-14, '09:12'))
  topup(w[ali.id], mei, 2000, at(-12, '17:40'))
  book({ who: ali, org: acme, room: hotDesk.room, day: -5, from: '09:00', to: '13:00', scope: 'seats', seatCount: 1, bookedOn: -8 })
  book({ who: ali, org: acme, room: meetingA.room, day: -2, from: '10:00', to: '11:00', scope: 'whole_room', bookedOn: -6 })
  pantryOrder(ali, [[kopi, 2], [sandwich, 1]], at(-3, '12:15'))
  topup(w[ali.id], ali, 10000, at(-2, '18:05'))
  topup(w[ali.id], ali, 2000, at(-2, '18:20'), 'failed')
  book({ who: ali, org: acme, room: classroom1.room, day: 2, from: '14:00', to: '16:00', scope: 'seats', seats: [classroom1.seats.C3, classroom1.seats.C4], bookedOn: -1 })
  const aliMeeting = book({ who: ali, org: acme, room: meetingA.room, day: 3, from: '15:00', to: '16:00', scope: 'whole_room', bookedOn: -1 })
  d.refundRequests.push({
    id: uuid(),
    bookingId: aliMeeting.id,
    requestedByUserId: ali.id,
    reason: 'Client meeting moved to their office.',
    requestedCents: aliMeeting.priceCents,
    approvedCents: null,
    status: 'pending',
    decidedByUserId: null,
    decidedAt: null,
    walletTransactionId: null,
    createdAt: at(0, '08:10'),
  })

  // Siti (employee, Acme)
  topup(w[siti.id], siti, 5000, at(-9, '10:00'))
  pantryOrder(siti, [[kopi, 1]], at(-1, '15:30'))

  // Mei (manager at Acme and Beta Co) + company wallets
  topup(w[mei.id], mei, 20000, at(-13, '08:45'))
  topup(orgWallet[acme.id], mei, 50000, at(-13, '08:50'))
  topup(orgWallet[beta.id], mei, 100000, at(-13, '08:55'))
  book({ who: mei, org: beta, room: classroom1.room, day: -1, from: '13:00', to: '14:00', scope: 'whole_room', bookedOn: -4 })
  book({ who: mei, org: acme, room: meetingA.room, day: 1, from: '10:00', to: '12:00', scope: 'whole_room', bookedOn: -3 })
  book({ who: mei, org: beta, room: hotDesk.room, day: 1, from: '09:00', to: '17:00', scope: 'seats', seatCount: 15, bookedOn: -2, payFrom: orgWallet[beta.id] })

  // Ben (employee, Beta Co, reports to Mei)
  topup(w[ben.id], ben, 5000, at(-11, '11:00'))
  book({ who: ben, org: beta, room: classroom1.room, day: 1, from: '09:00', to: '12:00', scope: 'seats', seats: [classroom1.seats.C1, classroom1.seats.C2], bookedOn: -2 })

  // ===== Tuition side (night) =====
  const student = (o: Organisation, fullName: string, guardianName: string, userId: UUID | null = null): Student => {
    const s: Student = {
      id: uuid(),
      orgId: o.id,
      fullName,
      guardianName,
      guardianPhone: '+65 8000 ' + String(1000 + d.students.length),
      guardianEmail: `${guardianName.split(' ')[0].toLowerCase()}@family.test`,
      userId,
      isActive: true,
      createdAt: created,
    }
    d.students.push(s)
    return s
  }
  const zoe = student(bright, 'Zoe Chen', 'Linda Chen', zoeUser.id)
  const ethan = student(bright, 'Ethan Goh', 'David Goh')
  const priya = student(bright, 'Priya Nair', 'Anita Nair')
  const marcus = student(bright, 'Marcus Teo', 'Jason Teo')
  const aisha = student(star, 'Aisha Rahim', 'Farah Rahim')
  student(star, 'Wei Jie Koh', 'Alan Koh')

  const klass = (o: Organisation, teacher: User, name: string, subject: string, classFormat: Class['classFormat'], feeModel: Class['feeModel'], feeCents: number, enrol: Student[]): Class => {
    const c: Class = { id: uuid(), orgId: o.id, teacherUserId: teacher.id, name, subject, classFormat, feeModel, feeCents, isActive: true }
    d.classes.push(c)
    for (const s of enrol) d.classEnrolments.push({ classId: c.id, studentId: s.id, status: 'active', enrolledAt: created })
    return c
  }
  const rajMaths = klass(bright, raj, 'Sec 3 E-Maths (Group)', 'Mathematics', 'group', 'per_session', 4000, [zoe, ethan, priya])
  const rajPhysics = klass(star, raj, 'JC1 Physics 1-to-1', 'Physics', 'one_to_one', 'per_session', 9000, [aisha])
  const linaEnglish = klass(bright, lina, 'P6 English Composition', 'English', 'group', 'monthly', 22000, [zoe, marcus])

  topup(w[raj.id], raj, 50000, at(-20, '20:00'))
  topup(w[lina.id], lina, 20000, at(-15, '21:00'))

  const session = (c: Class, b: Booking, attendance: [Student, boolean][] = []) => {
    const id = uuid()
    const past = b.status === 'completed'
    d.classSessions.push({ id, classId: c.id, bookingId: b.id, status: past ? 'held' : 'scheduled' })
    for (const [s, present] of attendance) d.sessionAttendance.push({ sessionId: id, studentId: s.id, present })
    return id
  }
  const income = (c: Class, amountCents: number, when: string, sessionId: UUID | null, s: Student | null, by: User) =>
    d.classIncome.push({ id: uuid(), classId: c.id, sessionId, studentId: s?.id ?? null, amountCents, source: 'reported', reportedByUserId: by.id, receivedAt: when, voidedAt: null, voidedByUserId: null })

  // Raj @ Bright: group maths in Classroom 1, weekly
  const m1 = session(rajMaths, book({ who: raj, org: bright, room: classroom1.room, day: -7, from: '19:00', to: '21:00', scope: 'whole_room', bookedOn: -19 }), [[zoe, true], [ethan, true], [priya, false]])
  income(rajMaths, 4000, at(-7, '21:05'), m1, zoe, raj)
  income(rajMaths, 4000, at(-7, '21:05'), m1, ethan, raj)
  session(rajMaths, book({ who: raj, org: bright, room: classroom1.room, day: 0, from: '19:00', to: '21:00', scope: 'whole_room', bookedOn: -19 }))
  session(rajMaths, book({ who: raj, org: bright, room: classroom1.room, day: 7, from: '19:00', to: '21:00', scope: 'whole_room', bookedOn: -19 }))
  // Raj @ Star: one-to-one physics in Meeting Room A
  const p1 = session(rajPhysics, book({ who: raj, org: star, room: meetingA.room, day: -5, from: '19:00', to: '20:30', scope: 'whole_room', bookedOn: -18 }), [[aisha, true]])
  income(rajPhysics, 9000, at(-5, '20:35'), p1, aisha, raj)
  session(rajPhysics, book({ who: raj, org: star, room: meetingA.room, day: 2, from: '19:00', to: '20:30', scope: 'whole_room', bookedOn: -18 }))
  // Lina @ Bright: English in Meeting Room A
  const e1 = session(linaEnglish, book({ who: lina, org: bright, room: meetingA.room, day: -6, from: '18:00', to: '19:30', scope: 'whole_room', bookedOn: -14 }), [[zoe, true], [marcus, true]])
  income(linaEnglish, 22000, at(-6, '19:40'), e1, zoe, lina)
  income(linaEnglish, 22000, at(-6, '19:40'), e1, marcus, lina)
  session(linaEnglish, book({ who: lina, org: bright, room: meetingA.room, day: 1, from: '18:00', to: '19:30', scope: 'whole_room', bookedOn: -14 }))

  // --- revenue share: 20% default per centre; settlements for the last finished month -----
  const agreement = (o: Organisation) => {
    const a = { id: uuid(), orgId: o.id, teacherUserId: null, classId: null, shareBps: 2000, effectiveFrom: ratesFrom, effectiveTo: null }
    d.revenueShareAgreements.push(a)
    return a
  }
  const brightDefault = agreement(bright)
  const starDefault = agreement(star)

  // The month before the oldest income above (7 days ago). Early in a month that income falls in
  // last month, and a settled month can't take new income, so last month then stays unsettled.
  const openMonth = `${addDays(today, -7).slice(0, 7)}-01`
  const settledEnd = addDays(openMonth, -1)
  const settledStart = `${settledEnd.slice(0, 7)}-01`
  const settle = (c: Class, agreementId: UUID, gross: number, status: 'pending' | 'invoiced' | 'paid', teacher: User) => {
    // the income those settlements were calculated from
    income(c, gross, sgTimestamp(addDays(settledStart, 14), '21:00'), null, null, teacher)
    d.revenueShareSettlements.push({
      id: uuid(),
      classId: c.id,
      agreementId,
      periodStart: settledStart,
      periodEnd: settledEnd,
      grossIncomeCents: gross,
      shareBps: 2000,
      shareAmountCents: Math.round((gross * 2000) / 10000),
      status,
      walletTransactionId: null,
      createdAt: sgTimestamp(openMonth, '09:00'),
    })
  }
  settle(rajMaths, brightDefault.id, 48000, 'paid', raj)
  settle(rajPhysics, starDefault.id, 36000, 'invoiced', raj)
  settle(linaEnglish, brightDefault.id, 44000, 'pending', lina)

  d.userDevices.push({ id: uuid(), userId: ali.id, platform: 'web', pushToken: null, lastSeenAt: at(-1, '09:00') })
  return d
}
