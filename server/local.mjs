import app from './index.mjs';
const port=Number(process.env.PORT||3000);
app.listen(port,()=>console.log(`Crystal Ribbon running on http://localhost:${port}`));
