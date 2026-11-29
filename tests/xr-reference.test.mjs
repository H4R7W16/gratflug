import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Vector3,Quaternion,Euler} from '../docs/vendor/three.module.js';
import {createBodyFrame,createDisplayAnchor,createMenuAnchor} from '../docs/xr-reference.mjs';

const v=(x=0,y=0,z=0)=>new Vector3(x,y,z);
const yaw=angle=>new Quaternion().setFromAxisAngle(v(0,1,0),angle);
const near=(a,b)=>assert.ok(a.distanceTo(b)<1e-7,JSON.stringify([a.toArray(),b.toArray()]));

test('the menu opens on the seated gaze, remains fixed during room motion and recenters on demand',()=>{
  const anchor=createMenuAnchor(),group=new Group(),center=v(0,0,-1.58),head=v(.25,1.21,-.16);
  const posture=new Quaternion().setFromEuler(new Euler(-.26,.73,.39,'YXZ'));
  anchor.place(group,head,posture);
  near(group.position,head);
  const openCenter=center.clone().applyQuaternion(group.quaternion).add(group.position);
  near(openCenter,center.clone().applyQuaternion(posture).add(head));
  const right=v(1,0,0).applyQuaternion(group.quaternion);
  assert.ok(Math.abs(right.y)<1e-7,'the text baseline stays level');
  const rotated=new Quaternion().setFromEuler(new Euler(-.61,-1.24,.12,'YXZ')),moved=v(.6,1.17,.1);
  for(let i=0;i<100;i++)anchor.place(group,moved,rotated);
  near(group.position,head);
  near(center.clone().applyQuaternion(group.quaternion).add(group.position),openCenter);
  assert.ok(group.quaternion.angleTo(rotated)>1);
  anchor.reset();anchor.place(group,moved,rotated);
  near(group.position,moved);
  near(center.clone().applyQuaternion(group.quaternion).add(group.position),center.clone().applyQuaternion(rotated).add(moved));
});

test('a moving chase boom or tracking-origin rotation preserves the physical pose of the room-fixed board for both eyes',()=>{
  const rig=new Group(),tracking=new Group(),group=new Group(),viewer=new Group(),board=new Group();
  rig.add(tracking);tracking.add(group,viewer);group.add(board);
  board.position.set(0,0,-1.58);
  viewer.position.set(.19,1.2,-.08);viewer.quaternion.setFromEuler(new Euler(-.17,-.83,0,'YXZ'));
  createMenuAnchor().place(group,viewer.position,viewer.quaternion);
  const eyes=[-.032,.032].map(offset=>{const eye=new Group();eye.position.x=offset;viewer.add(eye);return eye;});
  const toEye=eye=>{rig.updateMatrixWorld(true);return eye.worldToLocal(board.getWorldPosition(v()));};
  const before=eyes.map(toEye);
  near(before[0],v(.032,0,-1.58));near(before[1],v(-.032,0,-1.58));
  rig.position.set(130,15,45);rig.rotation.set(.1,1.2,0);
  tracking.position.set(-.3,-1.25,.12);tracking.rotation.y=-.64;
  eyes.forEach((eye,i)=>near(toEye(eye),before[i]));
  viewer.position.x+=.24;
  assert.ok(eyes.every((eye,i)=>toEye(eye).distanceTo(before[i])>.23));
});

test('a seat shift preserves symmetrical forward and back travel across the new hip position',()=>{
  const frame=createBodyFrame(),head=v(.4,1.3,-.2),rotation=yaw(.9);
  const left=v(-.2,-.65,.04),right=v(.2,-.65,.04);
  const inRoom=p=>p.clone().applyQuaternion(rotation).add(head);
  const a=inRoom(left),b=inRoom(right),outLeft=v(),outRight=v();
  frame.capture(head,rotation,a,b);frame.positions(head,a,b,outLeft,outRight);
  near(outLeft,left);near(outRight,right);
  const shift=v(.12,-.08,.08);head.add(shift);a.add(shift);b.add(shift);
  frame.positions(head,a,b,outLeft,outRight);near(outLeft,left);near(outRight,right);
  for(const dz of [-.19,.15,0]){
    const move=v(0,0,dz),l=left.clone().add(move),r=right.clone().add(move);
    frame.positions(head,inRoom(l),inRoom(r),outLeft,outRight);
    near(outLeft,l);near(outRight,r);
  }
  frame.positions(head.clone().add(v(0,.03,-.12)),a,b,outLeft,outRight);
  near(outLeft,left);near(outRight,right);
});

test('head and hands returning separately leave no steering bias at the original hip position',()=>{
  const frame=createBodyFrame(),head=v(0,1.35,0),left=v(-.18,.67,.04),right=v(.18,.67,.04);
  const a=v(),b=v(),step=v(0,0,-.10),movedHead=head.clone().add(step);
  frame.capture(head,yaw(0),left,right);
  frame.positions(movedHead,left.clone().add(step),right.clone().add(step),a,b);
  frame.positions(movedHead,left,right,a,b);
  frame.positions(head,left,right,a,b);
  near(a,left.clone().sub(head));near(b,right.clone().sub(head));
});

test('the flight HUD follows seated eye position and stays within six degrees immediately after a head turn',()=>{
  const anchor=createDisplayAnchor(),group=new Group(),head=v(-.12,1.12,.25);
  anchor.update(group,head,yaw(0),1/72);near(group.position,head);
  const turned=yaw(Math.PI/2);
  anchor.update(group,head,turned,1/72);assert.ok(group.quaternion.angleTo(turned)<.1);
  for(let i=0;i<72;i++)anchor.update(group,head,turned,1/72);
  assert.ok(group.quaternion.angleTo(turned)<.026);
  anchor.reset();const rolled=new Quaternion().setFromEuler(new Euler(0,0,.35,'YXZ'));
  anchor.update(group,head,rolled,0);assert.ok(group.quaternion.angleTo(yaw(0))<1e-7);
});
