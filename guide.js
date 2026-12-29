// The inside of the Guide page. Plain English, short sections.
window.GUIDE_HTML = `
<section>
  <h2>Starting a plan</h2>
  <p>A plan is a set of schools that become shelters, and the schools that take in their students.</p>
  <ol>
    <li>Choose a cluster, on the map or from the list. To leave it, press Clear cluster.</li>
    <li>Press Activate cluster. The panel shows how many people the cluster can house and how many more students it can take.</li>
    <li>Click the green schools one by one, on the map or in the list. Each school is placed at once.</li>
    <li>When the plan is ready, press Submit for approval. An administrator checks it and approves it.</li>
  </ol>
  <p>While a plan waits, you can change it or delete it.</p>
</section>

<section>
  <h2>Approving a plan</h2>
  <p>An administrator opens For approval and reads the plan. Then the administrator can approve it, which activates it and archives it, or send it back with a note.</p>
  <p>An activated plan can be downloaded at any time from Activated, as Excel or PDF.</p>
</section>

<section>
  <h2>Shelter levels and the double confirmation</h2>
  <p>Shelter levels are P3, P2, P1 and P0. Only P3 is open at the start.</p>
  <p>Levels open in this order: P3, then P2, then P1, then P0. Closing goes in the opposite order.</p>
  <p>Opening P1 or P0 needs two steps. The first step shows advice about that level. P1 is not to be used unless it is extremely urgent. P0 is not to be used as a shelter. The second step asks you to tick I understand, then press Open level P1. P0 stays locked until P1 is open.</p>
  <p>Closing a level closes no shelter. Shelters that are already open stay open.</p>
</section>

<section>
  <h2>War areas</h2>
  <p>A village with red stripes is in a war area. Its schools are out. Students of schools in a war area are not counted, because they have already moved.</p>
  <p>You can mark a village, unmark it, or mark a whole caza. When you save, the tool shows what will close. Shelters in a red area are listed so you can see them.</p>
</section>

<section>
  <h2>What the colours and symbols mean</h2>
  <ul>
    <li><span data-symbol="green"></span> Green circle with a plus: a green school, one that can become a shelter with the levels open now.</li>
    <li><span data-symbol="orange"></span> Orange house: a school that is a shelter now.</li>
    <li><span data-symbol="blue"></span> Blue square with a book: a teaching school. It always teaches.</li>
    <li><span data-symbol="grey"></span> Grey circle with a dash: a school that is not available.</li>
    <li>Red stripes mark war areas only. No school is shown in red.</li>
    <li>The yellow line is approximate.</li>
  </ul>
  <p>Colour is never the only sign. Each symbol also has its own shape.</p>
</section>

<section>
  <h2>How teaching schools are chosen</h2>
  <p>Before any school opens, the tool finds the fewest schools that can seat every student in the worst case, when buildings are shared in 2 + 2 + 2. These are the blue teaching schools. They never close.</p>
  <p>All other schools that are allowed become green. Green schools can be closed together.</p>
  <p>The panel gives the reason for each teaching school, in words.</p>
</section>

<section>
  <h2>Sharing a building: 3 + 3 and 2 + 2 + 2</h2>
  <p>A building can be shared by two or three schools. Each school teaches on its own days.</p>
  <ul>
    <li>3 + 3: two schools share. One teaches Monday to Wednesday, the other Thursday to Saturday.</li>
    <li>2 + 2 + 2: three schools share. One teaches Monday and Tuesday, one Wednesday and Thursday, one Friday and Saturday.</li>
    <li>Full week: one school alone in the building.</li>
  </ul>
  <p>Example: which school teaches in the building on each day.</p>
  <table>
    <thead>
      <tr><th>Day</th><th>Full week</th><th>3 + 3</th><th>2 + 2 + 2</th></tr>
    </thead>
    <tbody>
      <tr><td>Monday</td><td>School A</td><td>School A</td><td>School A</td></tr>
      <tr><td>Tuesday</td><td>School A</td><td>School A</td><td>School A</td></tr>
      <tr><td>Wednesday</td><td>School A</td><td>School A</td><td>School B</td></tr>
      <tr><td>Thursday</td><td>School A</td><td>School B</td><td>School B</td></tr>
      <tr><td>Friday</td><td>School A</td><td>School B</td><td>School C</td></tr>
      <tr><td>Saturday</td><td>School A</td><td>School B</td><td>School C</td></tr>
    </tbody>
  </table>
</section>

<section>
  <h2>Schools share days, never classes</h2>
  <p>Schools never mix. A school that moves in keeps its own days, students, teachers, language and shifts. Only the building is shared, by taking turns: some days for one school, other days for the other.</p>
  <p>Boys and girls, language and shift do not decide anything here. Only the building and its places matter.</p>
</section>

<section>
  <h2>Desks</h2>
  <p>Small desks are for kindergarten to Grade 6. Big desks are for Grade 7 and above.</p>
  <p>Secondary students only go to a school that has big desks. A school that stops at Grade 6 never receives them.</p>
  <p>If the desks may not match, the planner shows Check the desks first. Check them on site before the students move.</p>
</section>

<section>
  <h2>Plans add up</h2>
  <p>Each approved plan starts from the plans before it. Shelters that are open stay open, and the numbers add up from one plan to the next.</p>
</section>

<section>
  <h2>What is not covered</h2>
  <p>Children of displaced families are not part of this tool. It only shows how many more students a cluster can take when buildings are shared in 2 + 2 + 2.</p>
  <p>Students of schools that are occupied, not available or closed stay where they are. Their number is shown in the cluster panel when it is not zero.</p>
</section>

<section>
  <h2>Before you use a plan</h2>
  <ul>
    <li>Check each building on site: its places, its capacity and its desks.</li>
    <li>Places come from the May 2026 counts, or from 10 people per classroom.</li>
    <li>Some schools have no map position. Distances to them are not known.</li>
  </ul>
</section>
`;
