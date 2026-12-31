// Business rules of the mock API for stage 2. Uses the API functions directly.
import { beforeEach, describe, expect, it } from 'vitest'
import { admin, auth, bookings, centre, manager, pantry, rooms, student, teacher, wallets } from '../api'
import { addDays, formatDate, sgTimestamp, sgToday } from '../lib/time'

const as = async (email: string) => auth.loginAsDemo(email)
const orgIdOf = async (email: string, orgName: string) => {
  const me = await as(email)
  const c = me.contexts.find((x) => x.orgName === orgName)
  if (!c?.orgId) throw new Error(`${email} has no ${orgName}`)
  return c.orgId
}
const tomorrow = (t: string) => sgTimestamp(addDays(sgToday(), 1), t)
const err = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return (e as Error).message
  }
  throw new Error('expected an error')
}
const shareSum = (rows: { shareAmountCents: number; status: string }[]) => rows.filter((r) => r.status === 'open').reduce((n, r) => n + r.shareAmountCents, 0)

beforeEach(async () => {
  localStorage.clear()
  await auth.resetDemoData()
})

describe('manager', () => {
  it('sees their team, spending, team bookings and company wallet per company', async () => {
    const acme = await orgIdOf('mei@acme.test', 'Acme')
    const team = await manager.listTeam(acme)
    expect(team.map((m) => m.fullName)).toEqual(['Ali Rahman', 'Siti Nurhaliza'])
    const beta = await orgIdOf('mei@acme.test', 'Beta Co')
    expect((await manager.listTeam(beta)).map((m) => m.fullName)).toEqual(['Ben Lim'])

    const spending = await manager.getTeamSpending(acme)
    expect(spending.totalCents).toBe(spending.byMember.reduce((n, m) => n + m.totalCents, 0))
    const tb = await manager.listTeamBookings(acme)
    expect(tb.every((b) => b.orgName === 'Acme')).toBe(true)
    expect(new Set(tb.map((b) => b.bookedByName))).toEqual(new Set(['Ali Rahman', 'Mei Tan']))
    expect((await manager.getCompanyWallet(beta)).balanceCents).toBe(40000)
  })

  it('can top up a team member and the company wallet, and sees the new balance', async () => {
    const acme = await orgIdOf('mei@acme.test', 'Acme')
    const targets = await wallets.listTopupTargets(acme)
    expect(targets.map((t) => t.relation)).toEqual(['self', 'team_member', 'team_member', 'company'])
    const ali = targets.find((t) => t.ownerName === 'Ali Rahman')!
    const { topup: t } = await wallets.createTopup({ orgId: acme, walletId: ali.walletId, amountCents: 2000 })
    const res = await wallets.payTopup(t.id, '4242424242424242')
    expect(res.newBalanceCents).toBe(ali.balanceCents! + 2000)
  })

  it('team spending includes bookings paid from the company wallet, under who booked them', async () => {
    const beta = await orgIdOf('mei@acme.test', 'Beta Co')
    // Mei's 15-seat Hot Desk booking (S$600) was paid from Beta Co's company wallet a few days ago: maybe last month
    const paid = (await manager.getCompanyWallet(beta)).transactions.find((t) => t.amountCents === -60000)!
    const spending = await manager.getTeamSpending(beta, paid.createdAt.slice(0, 7))
    const mei = spending.byMember.find((m) => m.fullName.startsWith('Mei Tan'))!
    expect(mei.bookingsCents).toBeGreaterThanOrEqual(60000)
    expect(spending.totalCents).toBe(spending.byMember.reduce((n, m) => n + m.totalCents, 0))
  })

  it('managers can pay from the company wallet; it shows which wallet paid', async () => {
    const acme = await orgIdOf('mei@acme.test', 'Acme')
    const meeting = (await rooms.listRooms()).find((r) => r.name === 'Meeting Room A')!
    const before = (await manager.getCompanyWallet(acme)).balanceCents
    const mine = (await wallets.getMyWallet()).balanceCents
    const req = { orgId: acme, roomId: meeting.id, start: tomorrow('16:00'), end: tomorrow('17:00'), scope: 'whole_room' as const }
    const b = await bookings.createBooking({ ...req, payFrom: 'company' })
    expect(b.paidFrom).toBe('company')
    const kopi = (await pantry.listPantryItems()).find((i) => i.name === 'Kopi')!
    const order = await pantry.placePantryOrder({ lines: [{ itemId: kopi.id, qty: 2 }], orgId: acme, payFrom: 'company' })
    expect(order.balanceCents).toBe(before - b.priceCents - 360)
    expect((await manager.getCompanyWallet(acme)).balanceCents).toBe(before - b.priceCents - 360)
    expect((await wallets.getMyWallet()).balanceCents).toBe(mine) // own wallet untouched

    // transaction history labels the wallet; the company wallet says who paid
    const txns = await wallets.listMyTransactions()
    const paid = txns.filter((t) => t.walletName === 'Acme company wallet')
    expect(paid.map((t) => t.txnType).sort()).toEqual(['pantry_purchase', 'room_booking'])
    expect(paid.every((t) => !t.ownWallet && t.byName === 'Mei Tan')).toBe(true)
    expect(txns.some((t) => t.walletName === 'My wallet' && t.ownWallet)).toBe(true)
    expect((await manager.getCompanyWallet(acme)).transactions[0].byName).toBe('Mei Tan')

    // team spending splits own wallet vs company wallet
    const spend = await manager.getTeamSpending(acme)
    const meiLine = spend.byMember.find((m) => m.fullName.startsWith('Mei Tan'))!
    expect(meiLine.companyWalletCents).toBe(b.priceCents + 360)
    expect(spend.companyWalletCents).toBe(spend.byMember.reduce((n, m) => n + m.companyWalletCents, 0))

    // own wallet is still the default
    const own = await bookings.createBooking({ ...req, start: tomorrow('08:00'), end: tomorrow('09:00') })
    expect(own.paidFrom).toBe('own')
  })

  it('employees can only pay from their own wallet', async () => {
    const acme = await orgIdOf('ali@acme.test', 'Acme')
    const meeting = (await rooms.listRooms()).find((r) => r.name === 'Meeting Room A')!
    const req = { orgId: acme, roomId: meeting.id, start: tomorrow('16:00'), end: tomorrow('17:00'), scope: 'whole_room' as const }
    expect(await err(bookings.createBooking({ ...req, payFrom: 'company' }))).toMatch(/access/)
    const kopi = (await pantry.listPantryItems()).find((i) => i.name === 'Kopi')!
    expect(await err(pantry.placePantryOrder({ lines: [{ itemId: kopi.id, qty: 1 }], orgId: acme, payFrom: 'company' }))).toMatch(/access/)
    expect((await wallets.listMyTransactions()).every((t) => t.ownWallet)).toBe(true)
  })

  it('employees cannot use manager endpoints', async () => {
    const acme = await orgIdOf('ali@acme.test', 'Acme')
    expect(await err(manager.listTeam(acme))).toMatch(/access/)
  })
})

describe('teacher — everything per centre', () => {
  it('Raj sees only that centre’s classes and sessions', async () => {
    const bright = await orgIdOf('raj@tutors.test', 'Bright Tuition')
    const star = await orgIdOf('raj@tutors.test', 'Star Academy')
    expect((await teacher.listMyClasses(bright)).map((c) => c.name)).toEqual(['Sec 3 E-Maths (Group)'])
    expect((await teacher.listMyClasses(star)).map((c) => c.name)).toEqual(['JC1 Physics 1-to-1'])
    expect((await teacher.listMySessions(bright)).every((s) => s.booking.orgName === 'Bright Tuition')).toBe(true)
    expect((await teacher.getMyRevenueShare(star)).every((r) => r.orgName === 'Star Academy')).toBe(true)
    expect((await bookings.listMyBookings(star)).every((b) => b.orgName === 'Star Academy')).toBe(true)
  })

  it('books a class session at night rates, paid from the wallet; day hours are refused', async () => {
    const bright = await orgIdOf('raj@tutors.test', 'Bright Tuition')
    const [maths] = await teacher.listMyClasses(bright)
    const room = (await rooms.listRooms()).find((r) => r.name === 'Classroom 1')!
    const before = (await wallets.getMyWallet()).balanceCents
    const s = await teacher.bookClassSession({ orgId: bright, classId: maths.id, roomId: room.id, start: tomorrow('19:30'), end: tomorrow('21:30'), scope: 'whole_room' })
    expect(s.booking.priceCents).toBe(9000) // S$45/hr night rate × 2h
    expect(s.students).toHaveLength(3)
    expect((await wallets.getMyWallet()).balanceCents).toBe(before - 9000)
    expect(await err(teacher.bookClassSession({ orgId: bright, classId: maths.id, roomId: room.id, start: tomorrow('15:00'), end: tomorrow('16:00'), scope: 'whole_room' }))).toMatch(/Night rates.*6 pm–10 pm/)
  })

  it("can't book or report for a class at another centre or someone else's class", async () => {
    const star = await orgIdOf('raj@tutors.test', 'Star Academy')
    const bright = await orgIdOf('raj@tutors.test', 'Bright Tuition')
    const [physics] = await teacher.listMyClasses(star)
    expect(await err(teacher.reportIncome({ orgId: bright, classId: physics.id, amountCents: 1000, receivedOn: sgToday() }))).toMatch(/not yours/)
    const linaBright = await orgIdOf('lina@brighttuition.test', 'Bright Tuition')
    expect(await err(teacher.reportIncome({ orgId: linaBright, classId: physics.id, amountCents: 1000, receivedOn: sgToday() }))).toMatch(/not yours/)
  })

  it('refuses income dated in a settled month and says what to do instead', async () => {
    const bright = await orgIdOf('raj@tutors.test', 'Bright Tuition')
    const settled = (await teacher.getMyRevenueShare(bright)).find((r) => r.settlementId)!
    const report = (receivedOn: string) => teacher.reportIncome({ orgId: bright, classId: settled.classId, amountCents: 10000, receivedOn })
    const incomeBefore = (await teacher.listMyIncome(bright)).length
    expect(await err(report(`${settled.month}-20`))).toMatch(/is already settled for this class\. Please report this payment in the current month/)
    expect(await teacher.listMyIncome(bright)).toHaveLength(incomeBefore)
    await report(sgToday())
    expect(await teacher.listMyIncome(bright)).toHaveLength(incomeBefore + 1)
  })

  it('takes attendance only once a session has started', async () => {
    const bright = await orgIdOf('raj@tutors.test', 'Bright Tuition')
    const sessions = await teacher.listMySessions(bright)
    const past = sessions.find((s) => s.session.status === 'held')!
    const future = sessions.find((s) => Date.parse(s.booking.period.start) > Date.now() + 86400000)!
    const entries = past.students.map((st) => ({ studentId: st.id, present: true }))
    const saved = await teacher.saveAttendance(bright, past.session.id, entries)
    expect(saved.attendance.every((a) => a.present)).toBe(true)
    expect(await err(teacher.saveAttendance(bright, future.session.id, entries))).toMatch(/once the class has started/)
  })
})

describe('revenue share rules', () => {
  it('class > teacher > centre, only from the effective date; settlements keep their %', async () => {
    const bright = await orgIdOf('raj@tutors.test', 'Bright Tuition')
    const [maths] = await teacher.listMyClasses(bright)
    const settledBefore = (await teacher.getMyRevenueShare(bright)).filter((r) => r.settlementId)
    const rajUserId = (await auth.getMe())!.user.id
    const report = async (email: string, amountCents: number) => {
      const orgId = await orgIdOf(email, 'Bright Tuition')
      const [cls] = await teacher.listMyClasses(orgId)
      const before = shareSum(await teacher.getMyRevenueShare(orgId))
      await teacher.reportIncome({ orgId, classId: cls.id, amountCents, receivedOn: sgToday() })
      return shareSum(await teacher.getMyRevenueShare(orgId)) - before
    }

    expect(await report('raj@tutors.test', 10000)).toBe(2000) // centre default 20%

    await as('admin@deskdusk.test')
    await admin.addAgreement({ orgId: bright, teacherUserId: rajUserId, classId: null, shareBps: 3000, effectiveFrom: sgToday() })
    expect(await report('raj@tutors.test', 10000)).toBe(3000) // teacher rule beats centre
    expect(await report('lina@brighttuition.test', 10000)).toBe(2000) // Lina still on centre default

    await as('admin@deskdusk.test')
    await admin.addAgreement({ orgId: bright, teacherUserId: null, classId: maths.id, shareBps: 1000, effectiveFrom: sgToday() })
    expect(await report('raj@tutors.test', 10000)).toBe(1000) // class rule beats teacher

    // a future rule doesn't touch today's income
    await as('admin@deskdusk.test')
    await admin.addAgreement({ orgId: bright, teacherUserId: null, classId: maths.id, shareBps: 5000, effectiveFrom: addDays(sgToday(), 30) })
    expect(await report('raj@tutors.test', 10000)).toBe(1000)

    // backdated centre change: settled months keep their snapshot
    await as('admin@deskdusk.test')
    await admin.addAgreement({ orgId: bright, teacherUserId: null, classId: null, shareBps: 9000, effectiveFrom: addDays(sgToday(), -90) })
    await as('raj@tutors.test')
    const settledAfter = (await teacher.getMyRevenueShare(bright)).filter((r) => r.settlementId)
    expect(settledAfter).toEqual(settledBefore)
    expect(settledAfter[0].shareBps).toBe(2000)
  })

  it("rule targets report each centre's current %", async () => {
    await as('admin@deskdusk.test')
    const bright = (await admin.listRuleTargets()).find((t) => t.orgName === 'Bright Tuition')!
    expect(bright.centreShareBps).toBe(2000)
    await admin.addAgreement({ orgId: bright.orgId, teacherUserId: null, classId: null, shareBps: 1750, effectiveFrom: sgToday() })
    expect((await admin.listRuleTargets()).find((t) => t.orgName === 'Bright Tuition')!.centreShareBps).toBe(1750)
  })

  it('closes the previous rule the day before; only upcoming rules can be removed', async () => {
    await as('admin@deskdusk.test')
    const star = (await admin.listRuleTargets()).find((c) => c.orgName === 'Star Academy')!.orgId
    const from = addDays(sgToday(), 10)
    const added = await admin.addAgreement({ orgId: star, teacherUserId: null, classId: null, shareBps: 2500, effectiveFrom: from })
    let starRules = (await admin.listAgreements()).filter((a) => a.orgId === star)
    expect(starRules.find((a) => a.id !== added.id)!.effectiveTo).toBe(addDays(from, -1))
    await admin.removeAgreement(added.id)
    starRules = (await admin.listAgreements()).filter((a) => a.orgId === star)
    expect(starRules).toHaveLength(1)
    expect(starRules[0].effectiveTo).toBeNull()
    expect(await err(admin.removeAgreement(starRules[0].id))).toMatch(/already started/)
  })

  it('settlements move pending → invoiced → paid, never backwards', async () => {
    await as('admin@deskdusk.test')
    const rows = await admin.listRevenueRows()
    const pending = rows.find((r) => r.status === 'pending')!
    await admin.setSettlementStatus(pending.settlementId!, 'invoiced')
    await admin.setSettlementStatus(pending.settlementId!, 'paid')
    expect(await err(admin.setSettlementStatus(pending.settlementId!, 'invoiced'))).toMatch(/already paid/)
    expect(await err(admin.createSettlements(sgToday().slice(0, 7)))).toMatch(/ended/)
  })
})

describe('refunds', () => {
  it('approve part: refunds that amount, cancels the booking and frees the room', async () => {
    await as('admin@deskdusk.test')
    const [req] = (await admin.listRefundRequests()).filter((r) => r.status === 'pending')
    expect(req.requestedByName).toBe('Ali Rahman')
    const done = await admin.decideRefund(req.id, { action: 'approve_partial', amountCents: 1500 })
    expect(done.status).toBe('approved')
    expect(done.approvedCents).toBe(1500)
    expect(done.booking.status).toBe('cancelled')

    const acme = await orgIdOf('ali@acme.test', 'Acme')
    const txns = await wallets.listMyTransactions()
    expect(txns[0]).toMatchObject({ txnType: 'refund', amountCents: 1500 })
    // the room is free again for that slot
    const q = await bookings.quoteBooking({ orgId: acme, roomId: req.booking.roomId, start: req.booking.period.start, end: req.booking.period.end, scope: 'whole_room' })
    expect(q.priceCents).toBe(req.requestedCents)
  })

  it('approve full refunds everything; reject keeps the booking; decided requests are final', async () => {
    const acme = await orgIdOf('ali@acme.test', 'Acme')
    const upcoming = (await bookings.listMyBookings(acme)).filter((b) => b.status === 'confirmed' && !b.refundRequest)
    const r2 = await bookings.requestCancellation(upcoming[0].id, 'Changed plans')
    const before = (await wallets.getMyWallet()).balanceCents

    await as('admin@deskdusk.test')
    const [first] = (await admin.listRefundRequests()).filter((r) => r.status === 'pending' && r.id !== r2.id)
    await admin.decideRefund(first.id, { action: 'reject' })
    const full = await admin.decideRefund(r2.id, { action: 'approve_full' })
    expect(full.approvedCents).toBe(upcoming[0].priceCents)
    expect(await err(admin.decideRefund(first.id, { action: 'approve_full' }))).toMatch(/already been decided/)

    await as('ali@acme.test')
    expect((await wallets.getMyWallet()).balanceCents).toBe(before + upcoming[0].priceCents)
    const mine = await bookings.listMyBookings(acme)
    expect(mine.find((b) => b.id === first.bookingId)!.status).toBe('confirmed')
  })

  it('a partial refund can’t be the full amount or more', async () => {
    await as('admin@deskdusk.test')
    const [req] = (await admin.listRefundRequests()).filter((r) => r.status === 'pending')
    expect(await err(admin.decideRefund(req.id, { action: 'approve_partial', amountCents: req.requestedCents + 1 }))).toMatch(/between/)
  })
})

describe('student and centre admin', () => {
  it('Zoe sees her classes, rooms and only her own attendance', async () => {
    const bright = await orgIdOf('zoe@students.test', 'Bright Tuition')
    const tt = await student.getMyTimetable(bright)
    expect(tt.classes.map((c) => c.className).sort()).toEqual(['P6 English Composition', 'Sec 3 E-Maths (Group)'])
    expect(tt.sessions.every((s) => s.roomName)).toBe(true)
    expect(tt.sessions.some((s) => s.present === true)).toBe(true)
    expect(JSON.stringify(tt)).not.toContain('Ethan') // no other students' names
  })

  it('Grace sees only Bright Tuition', async () => {
    const bright = await orgIdOf('grace@brighttuition.test', 'Bright Tuition')
    const o = await centre.getCentreOverview(bright)
    expect(o.teachers.map((t) => t.fullName)).toEqual(['Lina Ong', 'Raj Kumar'])
    expect(o.classes.map((c) => c.name)).not.toContain('JC1 Physics 1-to-1')
    expect(o.revenue.every((r) => r.orgName === 'Bright Tuition')).toBe(true)
  })
})

describe('platform admin', () => {
  it('only staff can use admin endpoints', async () => {
    await as('mei@acme.test')
    expect(await err(admin.getOverview())).toMatch(/DeskDusk staff/)
  })

  it('manages rooms, seats, rates and pantry stock', async () => {
    await as('admin@deskdusk.test')
    const meeting = (await admin.listRoomsAdmin()).find((r) => r.name === 'Meeting Room A')!
    expect(await err(admin.addSeat(meeting.id))).toMatch(/raise the capacity/)
    await admin.updateRoom(meeting.id, { capacity: 7 })
    const seat = await admin.addSeat(meeting.id)
    expect(seat.label).toBe('A7')
    const rate = meeting.rates.find((r) => r.audience === 'company' && r.priceBasis === 'room_per_hour')!
    await admin.updateRate(rate.id, { priceCents: 5000, startTime: '08:00', endTime: '18:00' })
    expect(await err(admin.updateRoom(meeting.id, { capacity: 3 }))).toMatch(/Remove seats/)

    const room = await admin.createRoom({ name: 'Classroom 2', capacity: 4, seatingMode: 'assigned', dayRoomCents: 4000, daySeatCents: 600, nightRoomCents: 3000, nightSeatCents: 500 })
    expect(room.seats.map((s) => s.label)).toEqual(['C1', 'C2', 'C3', 'C4'])
    expect(room.rates).toHaveLength(4)

    const item = (await admin.listPantryAdmin()).find((i) => i.name === 'Egg Mayo Sandwich')!
    await admin.updatePantryItem(item.id, { stockQty: 10 })
    expect(await err(admin.updatePantryItem(item.id, { stockQty: -1 }))).toMatch(/below 0/)
    const overview = await admin.getOverview()
    expect(overview.pendingRefunds).toBe(1)
  })
})

describe('formatting', () => {
  it('shows the year only for dates outside this year', () => {
    const thisYear = sgToday().slice(0, 4)
    expect(formatDate(`${thisYear}-03-02`)).not.toContain(thisYear)
    expect(formatDate('2025-01-01')).toContain('2025')
  })
})
