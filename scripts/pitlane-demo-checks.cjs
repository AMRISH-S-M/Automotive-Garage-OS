// Pass the directory containing the CommonJS build of the demo domain modules.
const assert = require('node:assert/strict')
const path = require('node:path')
const root = process.argv[2]
const { localDay, roles } = require(path.join(root, 'pitlane.js'))
const { createDemo, allocate, alternateStock, missing, summary, timeline, journey, customersFor, makeCampaign } = require(path.join(root, 'pitlane-demo.js'))
const { ask, prompts, copilotAccess } = require(path.join(root, 'pitlane-copilot.js'))

const today = localDay()
const demo = createDemo()
const job = demo.jobs.find(j => j.id === 'RO-1048')
const oil = demo.parts.find(p => p.branch === job.branch && p.oem === job.requirement.oem)
const dayPlan = allocate(demo, job, today).choices
assert(dayPlan.length > 1, 'Provide an alternative assignment for the seeded repair')
assert(dayPlan.every(a => a.tech.skills.toLowerCase().includes('maintenance') && a.start >= 540 && a.end <= 1080))
oil.stock = 0
assert.equal(missing(demo, job), 4)
assert(summary(demo).alerts.some(a => a.job?.id === job.id && a.action === 'stock'))
assert.equal(allocate(demo, job, today).choices.length, 0)
const source = alternateStock(demo, job, demo.parts)
assert(source)
source.stock -= 4
oil.stock += 4
assert.equal(missing(demo, job), 0)
const assignment = allocate(demo, job, today).choices[0]
assert(assignment)
job.tech = assignment.tech.name
job.bay = assignment.bay
job.allocation = { techId: assignment.tech.id, day: today, start: assignment.start, end: assignment.end }
demo.records.Leave = [{ title: assignment.tech.name, owner: assignment.tech.id, branch: job.branch, status: 'Approved', date: today }]
assert(allocate(demo, job, today).choices.every(a => a.tech.id !== assignment.tech.id))

// Both estimate milestones share the same operational status, so exercise their event ordering.
const repair = { ...job, status: 'Diagnosis' }
const notices = []
assert.equal(journey(repair, notices).upcoming[0], 'Estimate Sent')
repair.status = 'Estimate Pending'
notices.unshift({ title: 'Demo journey · Estimate Sent', value: repair.id, notes: `v${repair.version}` })
assert.equal(journey(repair, notices).upcoming[0], 'Approval Pending')
notices.unshift({ title: 'Demo journey · Approval Pending', value: repair.id, notes: `v${repair.version}` })
assert.equal(journey(repair, notices).upcoming[0], 'Approved')
const wash = demo.jobs.find(j => j.id === 'WD-2035')
assert.equal(journey(wash).upcoming[0], 'Collected')
job.status = wash.status = 'Completed'
job.finishedAt = wash.finishedAt = new Date().toISOString()
assert(timeline(demo, job.vehicle).some(e => e.kind === 'Maintenance' && e.job?.id === job.id))
assert(timeline(demo, job.vehicle).some(e => e.kind === 'Detailing' && e.job?.id === wash.id))
assert(!summary(demo).jobs.some(j => j.id === job.id || j.id === wash.id))

const profiles = customersFor(demo)
assert(profiles.find(c => c.c.id === 'CU-103').tags.includes('At-risk customers'))
assert(!makeCampaign('Preview', 'Schedule review', profiles).audience.includes('CU-104'))
const all = { branch: 'all', from: today, to: today, division: 'all' }
const supported = prompts[0][1]
const current = ask(demo, supported, all, copilotAccess(1))
assert.equal(current.rows.find(r => r.label === 'Chennai Central').value, summary({ ...demo, jobs: demo.jobs.filter(j => j.date === today) }).branches[0].jobs)
assert(ask(demo, supported, { ...all, from: '2020-01-01', to: '2020-01-02' }, copilotAccess(1)).rows.every(r => r.value === 0))
assert.equal(ask(demo, supported, all, copilotAccess(6)), null)
assert.equal(ask(demo, 'Where is the moon?', all, copilotAccess(1)), null)
assert.equal(roles.length, 10)
assert.deepEqual(roles[8].nav.filter(n => ['Control Tower','Resource Allocation','Vehicle Passport','Vehicle Journey','Customer Intelligence','Business Copilot'].includes(n)), ['Vehicle Passport', 'Vehicle Journey'])
assert(roles.slice(1).every(r => r.nav.every(n => roles[0].nav.includes(n))))
console.log('PITLANE demo checks passed: allocation, stock, journey, passport, retention, Copilot and role configuration')
