// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console} from "forge-std/Script.sol";
import {HackUSD} from "../src/HackUSD.sol";
import {ConfidentialHackUSD} from "../src/ConfidentialHackUSD.sol";
import {CrackTheVault} from "../src/CrackTheVault.sol";

/// CHUSD=0x… forge script script/DeployVault.s.sol --rpc-url bsc_testnet --broadcast --legacy --with-gas-price 1gwei
/// Then set the password: cd ../sdk-demo && npm run set-password
/// Deploys CrackTheVault for an existing cHUSD and fills it with 100 cHUSD.
contract DeployVault is Script {
    uint256 internal constant PRIZE = 100e6; // 100 cHUSD (6 decimals)

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        ConfidentialHackUSD cHUSD = ConfidentialHackUSD(vm.envAddress("CHUSD"));
        HackUSD hUSD = HackUSD(address(cHUSD.underlying()));

        vm.startBroadcast(pk);
        CrackTheVault vault = new CrackTheVault(cHUSD); // draws the secret code
        hUSD.mint(vm.addr(pk), PRIZE);
        hUSD.approve(address(cHUSD), PRIZE);
        cHUSD.wrap(address(vault), PRIZE); // shield 100 hUSD straight into the vault
        vm.stopBroadcast();

        console.log("CrackTheVault:", address(vault));
        console.log("Prize: 100 cHUSD, amount now encrypted inside the vault");
    }
}
