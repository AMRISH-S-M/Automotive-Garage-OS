export type MachineKind='engine'|'speed'|'lift'|'wheel'|'scan'|'receipt'|'ledger'
export const clamp=(n:number)=>Math.max(0,Math.min(1,n))
const ease=(n:number)=>clamp(n)**2*(3-2*clamp(n))
const rampIntegral=(n:number)=>{
 const t=clamp(n)
 return t**3-.5*t**4+Math.max(0,n-1)
}
const polar=(x:number,y:number,r:number,a:number)=>[x+r*Math.cos(a*Math.PI/180),y+r*Math.sin(a*Math.PI/180)]

function Dial({x,y,r,value,units,max}:{x:number;y:number;r:number;value:number;units:string;max:number}) {
 const start=142,span=256
 const arc=(to:number)=>`M${polar(x,y,r,start).join(' ')} A${r} ${r} 0 ${to-start>180?1:0} 1 ${polar(x,y,r,to).join(' ')}`
 const end=start+span*clamp(value/max)
 return <g>
  <circle cx={x} cy={y} r={r+10} fill="#0e1823" stroke="#53687b" strokeWidth="2"/>
  <path d={arc(start+span)} stroke="#304457" strokeWidth="5"/>
  {value>0&&<path d={arc(end)} stroke="currentColor" strokeWidth="5" strokeLinecap="round"/>}
  {Array.from({length:25},(_,i)=>{
   const a=start+span*i/24
   const [x1,y1]=polar(x,y,r-7,a),[x2,y2]=polar(x,y,r-(i%4===0?17:12),a)
   return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={i>=21?'#ffad80':'#bccee0'} strokeWidth={i%4===0?2.2:1.2}/>
  })}
  <path d={`M${x-6} ${y-2} L${x+r-19} ${y} L${x-6} ${y+2} Z`} transform={`rotate(${end} ${x} ${y})`} fill="#f8fbff"/>
  <circle cx={x} cy={y} r="6" fill="currentColor"/>
  <text x={x} y={y+r*.55} fill="#e8f3ff" textAnchor="middle" fontSize={r*.32} fontWeight="700">{value.toLocaleString('en-IN')}</text>
  <text x={x} y={y+r*.81} fill="#c2d2e2" textAnchor="middle" fontSize={r*.21}>{units}</text>
 </g>
}

export default function Machine({kind,p}:{kind:MachineKind;p:number}) {
 const sweep=ease((p-.05)*1.75),release=ease((p-.67)*3.1)
 const rpm=p===0?0:Math.round((760+5250*sweep-5140*release)/10)*10
 const speed=Math.round(150*sweep*(1-release))
 // Show the mechanism in slow motion; the crank still accelerates with the gauge.
 const phase=2*Math.PI*(760*p+5250*rampIntegral((p-.05)*1.75)/1.75-5140*rampIntegral((p-.67)*3.1)/3.1)/365
 const lift=46*ease(p*1.2)
 return <svg aria-hidden="true" viewBox="0 0 420 226" className="block w-full max-h-[36dvh]" fill="none">
  <defs><linearGradient id="gate-steel" x1="0%" x2="100%" y1="0%" y2="0%"><stop stopColor="#344a60"/><stop offset=".48" stopColor="#c2d2e2"/><stop offset="1" stopColor="#3a5065"/></linearGradient><pattern id="gate-grid" width="21" height="21" patternUnits="userSpaceOnUse"><path d="M21 0H0V21" stroke="#2c4357" strokeOpacity=".42"/></pattern></defs>
  <rect width="420" height="226" fill="url(#gate-grid)"/>
  {kind==='engine'&&<><rect x="27" y="31" width="214" height="170" rx="18" fill="#111e2c" stroke="#4c6278" strokeWidth="2"/><path d="M48 50h172M48 176h172" stroke="#526d85" strokeDasharray="4 5"/>
   {[75,134,193].map((x,i)=>{
    // A fixed-length connecting rod links each wrist pin to its rotating crank throw.
    const a=phase+i*2*Math.PI/3, pinX=x+14*Math.sin(a), pinY=151+14*Math.cos(a)
    const wristY=pinY-Math.sqrt(66**2-(pinX-x)**2)
    return <g key={x}>
     <rect x={x-20} y="54" width="40" height="115" rx="7" fill="#090f18" stroke="#64778b"/>
     <circle cx={x} cy="151" r="18" fill="#1f3447" stroke="#7890a7"/>
     <path d={`M${x} 151 L${pinX} ${pinY} L${x} ${wristY}`} stroke="url(#gate-steel)" strokeWidth="8" strokeLinejoin="round"/>
     <rect x={x-15} y={wristY-11} width="30" height="22" rx="3" fill="url(#gate-steel)" stroke="#d7e2ee"/>
     <path d={`M${x-14} ${wristY-6}h28`} stroke="#263647" strokeWidth="2"/>
     <circle cx={pinX} cy={pinY} r="4" fill="currentColor"/>
    </g>
   })}<Dial x={330} y={111} r={63} value={rpm} units="RPM" max={7000}/></>}
  {kind==='speed'&&<><Dial x={210} y={108} r={85} value={speed} units="km/h" max={180}/><path d="M46 116h52m-33 13h32m226-13h51m-51 13h32" stroke="currentColor" strokeWidth="2" opacity=".75"/></>}
  {kind==='lift'&&<><path d="M61 195H359M87 188V48h19v140m209 0V48h19v140" stroke="url(#gate-steel)" strokeWidth="8"/><path d={`M96 189V${162-lift}M324 189V${162-lift}`} stroke="currentColor" strokeWidth="3"/><g transform={`translate(0 ${-lift})`}><path d="M102 161h216" stroke="currentColor" strokeWidth="7"/><path d="M125 144l7-19 27-7 27-20h58l26 20 26 9 4 17z" fill="#223649" stroke="#a8bed2" strokeWidth="3"/><path d="M169 118l20-15h48l21 15z" fill="#0b1621" stroke="currentColor"/>{[154,272].map(x=><circle key={x} cx={x} cy="146" r="13" fill="#0c131b" stroke="#a4bacf" strokeWidth="4"/>)}</g></>}
  {kind==='wheel'&&<><circle cx="210" cy="112" r="88" fill="#161f2a" stroke="#788ca3" strokeWidth="6"/><circle cx="210" cy="112" r="62" fill="#111a24" stroke="currentColor" strokeWidth="3"/><g transform={`rotate(${p*p*990} 210 112)`}>{Array.from({length:10},(_,i)=><path key={i} d="M205 105l-6-53 13-3 3 56z" transform={`rotate(${i*36} 210 112)`} fill="url(#gate-steel)" stroke="#adbed0"/>)}</g><circle cx="210" cy="112" r="19" fill="#33465a" stroke="#dce8f3" strokeWidth="2"/><path d="M263 90q15 22 0 44" stroke="currentColor" strokeWidth="10"/></>}
  {kind==='scan'&&<><rect x="86" y="28" width="248" height="170" rx="15" fill="#0f1c29" stroke="#6b8094" strokeWidth="3"/><path d="M186 63q25-12 49 0l12 27v66l-10 14h-54l-10-14V90z M174 91h73m-73 57h73m-64-55 9 16h35l9-16m-52 53 9-13h35l8 13" fill="#192d3d" stroke="currentColor" strokeWidth="2"/><path d={`M103 ${50+129*sweep}h214`} stroke="currentColor" strokeWidth="3"/><path d="M110 72h28m-28 13h17m153 65h27m-27 13h18" stroke="#9cafc1" strokeWidth="2"/></>}
  {kind==='receipt'&&<><path d="M119 86h182l18 97H101z" fill="#223548" stroke="#6c839a" strokeWidth="3"/><g transform={`translate(0 ${-52*sweep})`}><path d="M158 99h104v64H158z" fill="#b9ccdc"/><path d="M169 110h80m-80 10h48m-48 10h80m-80 10h66" stroke="#2d485b" strokeWidth="2"/></g><path d="M120 113h180l19 70H101z" fill="#192938" stroke="#6c839a" strokeWidth="3"/><path d="M142 112h137m-135 32h22m9 0h22m9 0h22m9 0h22m-115 13h22m9 0h22m9 0h22m9 0h22" stroke="currentColor" strokeWidth="3"/></>}
  {kind==='ledger'&&<><rect x="92" y="30" width="236" height="168" rx="14" fill="#111d2a" stroke="#5a748c" strokeWidth="2"/>{[.45,.8,.6,1,.78].map((n,i)=><rect key={i} x={118+i*38} y={163-n*90*sweep} width="22" height={n*90*sweep} rx="3" fill="currentColor" opacity={.55+i*.1}/>)}<path d="M113 163h190m-190 11h190" stroke="#96abc0"/></>}
 </svg>
}
